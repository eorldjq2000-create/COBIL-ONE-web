import type { HometaxCollectKind, HometaxCollectProvider, HometaxJobStatus } from '@/lib/finance/taxInvoice/hometaxProvider';
import { buildVatDocId } from '@/lib/finance/vat/vatItemSchema';
import { getQuarterDateRange } from '@/lib/finance/vat/vatQuarterHelper';

export interface CollectHometaxDeps {
  db: any;
  company_code: string;
  corpNum: string;
  kind: HometaxCollectKind;
  quarter: string;
  provider: HometaxCollectProvider;
  maxPollMs?: number;
  pollIntervalMs?: number;
}

export async function storeHometaxItems(
  db: any,
  company_code: string,
  quarter: string,
  items: any[]
): Promise<{ inserted: number; duplicates: number }> {
  let inserted = 0;
  let duplicates = 0;
  const fingerprintMap = new Map<string, number>();

  for (const item of items) {
    const docId = buildVatDocId(item, fingerprintMap);
    const docData = {
      ...item,
      period: quarter,
      created_at: new Date().toISOString(),
      type: item.kind,
      taxType: 'TAXABLE',
      supplyAmount: item.supply,
      vatAmount: item.vat,
      totalAmount: item.supply + item.vat,
      businessName: item.counterparty_name,
      businessNumber: item.counterparty_biz_no || '',
      date: item.issue_date,
    };

    const docRef = db.collection(`Companies/${company_code}/VatTransactions`).doc(docId);
    try {
      await docRef.create(docData);
      inserted++;
    } catch (dupErr: any) {
      const isDup = dupErr?.code === 6 || dupErr?.code === 'ALREADY_EXISTS' ||
        /already exists/i.test(String(dupErr));
      if (isDup) duplicates++;
      else throw dupErr;
    }
  }

  return { inserted, duplicates };
}

export async function fetchAndSaveJobResults(
  db: any,
  company_code: string,
  corpNum: string,
  quarter: string,
  jobId: string,
  provider: HometaxCollectProvider
): Promise<{ inserted: number; duplicates: number; total: number }> {
  let page = 1;
  let totalInserted = 0;
  let totalDuplicates = 0;
  let total = 0;
  let hasMore = true;

  while (hasMore) {
    const searchRes = await provider.search(corpNum, jobId, page, 100);
    if (!searchRes.ok) break;
    total = searchRes.total;
    const items = searchRes.items;
    if (!items || items.length === 0) break;

    const { inserted, duplicates } = await storeHometaxItems(db, company_code, quarter, items);
    totalInserted += inserted;
    totalDuplicates += duplicates;

    if (page >= searchRes.pageCount || items.length < 100) {
      hasMore = false;
    } else {
      page++;
    }
  }

  await db.collection(`Companies/${company_code}/HometaxJobs`).doc(jobId).set({
    status: 'COMPLETED',
    inserted: totalInserted,
    duplicates: totalDuplicates,
    total,
    completed_at: new Date().toISOString(),
  }, { merge: true });

  return { inserted: totalInserted, duplicates: totalDuplicates, total };
}

export async function collectHometaxPeriod(deps: CollectHometaxDeps) {
  const { from, to } = getQuarterDateRange(deps.quarter);
  const reqRes = await deps.provider.requestJob(deps.corpNum, deps.kind, from, to);
  if (!reqRes.ok) {
    return { ok: false, code: reqRes.code, error: reqRes.message || '수집 작업 요청 실패' };
  }

  const jobId = reqRes.jobId;
  const jobRef = deps.db.collection(`Companies/${deps.company_code}/HometaxJobs`).doc(jobId);
  await jobRef.set({
    jobId,
    kind: deps.kind,
    quarter: deps.quarter,
    from,
    to,
    status: 'WAITING',
    created_at: new Date().toISOString(),
  });

  const start = Date.now();
  const maxPoll = deps.maxPollMs ?? 60000;
  const interval = deps.pollIntervalMs ?? 500;
  let status: HometaxJobStatus = 'WAITING';
  let errorReason: string | undefined;

  while (Date.now() - start < maxPoll) {
    const stateRes = await deps.provider.getJobState(deps.corpNum, jobId);
    if (stateRes.ok) {
      status = stateRes.status;
      errorReason = stateRes.errorReason;
      if (status === 'COMPLETED' || status === 'FAILED') break;
    }
    await new Promise((r) => setTimeout(r, interval));
  }

  if (status === 'COMPLETED') {
    const saved = await fetchAndSaveJobResults(deps.db, deps.company_code, deps.corpNum, deps.quarter, jobId, deps.provider);
    return { ok: true as const, status: 'COMPLETED' as const, jobId, ...saved };
  }

  if (status === 'FAILED') {
    await jobRef.set({ status: 'FAILED', errorReason: errorReason || '실패' }, { merge: true });
    return { ok: false as const, status: 'FAILED' as const, jobId, error: errorReason || '수집 작업 실패' };
  }

  await jobRef.set({ status: 'RUNNING' }, { merge: true });
  return { ok: true as const, status: 'RUNNING' as const, jobId, message: '수집 작업이 진행 중입니다. 잠시 후 다시 확인하세요.' };
}
