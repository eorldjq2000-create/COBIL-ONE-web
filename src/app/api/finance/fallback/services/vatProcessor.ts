import { db } from '@/lib/firebaseAdmin';
import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';
import ExcelJS from 'exceljs';
import { worksheetToJson } from '@/lib/excel/exceljsRead';
import { toKstDateString } from '@/lib/kst';
import { normalizeUsageDate } from '@/lib/finance/usageDate';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';
import { MAX_ROWS, MAX_SHEETS, BATCH_CHUNK_SIZE, FallbackProcessingError } from '../types';

async function ensureAccount135(adminDb: any, cc: string) {
  try {
    await adminDb.collection('Companies').doc(cc).collection('Accounts').doc('135').create({
      code: '135', name: '부가세대급금', type: 'ASSET', description: '부가세대급금 계정',
      is_default: true, active: true, created_at: new Date(),
    });
  } catch (e: any) {
    const m = String(e?.message || '');
    if (e?.code !== 6 && e?.code !== 'ALREADY_EXISTS' && !m.includes('ALREADY_EXISTS') && !m.toLowerCase().includes('already exists')) {
      console.warn(`[vatProcessor] Accounts/135 생성 경고: ${m}`);
    }
  }
}

export async function processVatFallback({
  userCompanyCode, buffer, objectKey, hash: _hash, timestamp, fileName, uid,
}: {
  userCompanyCode: string; buffer: Buffer; objectKey: string; hash: string; timestamp: string; fileName: string; uid: string;
}) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  if (workbook.worksheets.length > MAX_SHEETS) throw new Error(`과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).`);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) throw new Error(`PARSE_EMPTY: [${fileName}] 파일에 시트가 존재하지 않습니다.`);
  const jsonRows: Record<string, unknown>[] = worksheetToJson(worksheet);
  if (jsonRows.length > MAX_ROWS) throw new Error(`처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).`);

  const parsedRows: Array<NonNullable<ReturnType<typeof parseTaxInvoiceExcelRow>>> = [];
  for (const row of jsonRows) {
    const parsed = parseTaxInvoiceExcelRow(row);
    if (parsed) parsedRows.push(parsed);
  }
  if (parsedRows.length === 0) throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);

  const postingMode = await getPostingMode(db, userCompanyCode);
  const entryStatus = resolveEntryStatus(postingMode, 'AUTO');

  let journalSkippedCount = 0;
  const hashCounts = new Map<string, number>();
  interface PreparedRow {
    parsed: NonNullable<ReturnType<typeof parseTaxInvoiceExcelRow>>;
    journalData?: any;
    journalDocId?: string;
    invoiceDocId: string;
    journalSkippedReason?: string;
  }

  const preparedRows: PreparedRow[] = [];
  const journalRefMap = new Map<string, any>();

  for (const parsed of parsedRows) {
    const count = (hashCounts.get(parsed.hash) || 0) + 1;
    hashCounts.set(parsed.hash, count);
    const invoiceDocId = count === 1 ? parsed.hash : `${parsed.hash}_${count}`;

    let journalData: any;
    let journalDocId: string | undefined;
    let journalSkippedReason: string | undefined;

    if (parsed.type === '매입') {
      if (parsed.type_explicit !== true) {
        journalSkippedReason = 'TYPE_NOT_EXPLICIT';
      } else {
        const normDate = parsed.date ? normalizeUsageDate(parsed.date) : toKstDateString();
        if (!normDate) {
          journalSkippedReason = 'INVALID_DATE';
        } else {
          const roundedTax = Math.round(parsed.tax_amount);
          if (roundedTax <= 0) {
            journalSkippedReason = 'SCHEMA_INVALID';
          } else {
            const candidateId = count === 1 ? `PVAT_${parsed.hash}` : `PVAT_${parsed.hash}_${count}`;
            const candidateData = {
              type: 'MANUAL' as const,
              date: normDate,
              total_amount: roundedTax,
              description: `[매입 부가세] ${parsed.client}`,
              source: 'PURCHASE_VAT',
              source_doc_id: invoiceDocId,
              status: entryStatus,
              lines: [
                { account_code: '135', account_name: '부가세대급금', debit: roundedTax, credit: 0, memo: `[매입 부가세] ${parsed.client}` },
                { account_code: '251', account_name: '외상매입금', debit: 0, credit: roundedTax, memo: `[매입 부가세] ${parsed.client}` },
              ],
              created_at: timestamp,
              created_by: uid,
            };

            const parseResult = JournalEntrySchema.safeParse(candidateData);
            let isValid = false;
            if (parseResult.success) {
              try { assertBalanced(parseResult.data); isValid = true; } catch { isValid = false; }
            }

            if (isValid) {
              journalData = candidateData;
              journalDocId = candidateId;
              if (!journalRefMap.has(journalDocId)) {
                journalRefMap.set(journalDocId, db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(journalDocId));
              }
            } else {
              journalSkippedReason = 'SCHEMA_INVALID';
            }
          }
        }
      }
      if (journalSkippedReason) journalSkippedCount++;
    }

    preparedRows.push({ parsed, journalData, journalDocId, invoiceDocId, journalSkippedReason });
  }

  if (preparedRows.some(r => r.journalDocId && r.journalData)) {
    await ensureAccount135(db, userCompanyCode);
  }

  const existingJournalIds = new Set<string>();
  const journalRefs = Array.from(journalRefMap.values());
  for (let i = 0; i < journalRefs.length; i += 100) {
    const chunk = journalRefs.slice(i, i + 100);
    const snapshots = await db.getAll(...chunk);
    for (const snap of snapshots) {
      if (snap.exists) existingJournalIds.add(snap.id);
    }
  }

  let parsedCount = 0;
  let batch = db.batch();
  let opCount = 0, committedCount = 0, committedBatches = 0;

  for (const { parsed, journalData, journalDocId, invoiceDocId, journalSkippedReason } of preparedRows) {
    const vatDocRef = db.collection('Companies').doc(userCompanyCode).collection('TaxInvoices').doc(invoiceDocId);
    const taxInvoiceDoc: Record<string, any> = {
      type: parsed.type, client: parsed.client, supply_amount: parsed.supply_amount,
      tax_amount: parsed.tax_amount, date: parsed.date, app_no: parsed.app_no,
      status: 'SUCCESS', fileObjectKey: objectKey, created_at: timestamp, created_by: uid,
    };

    if (journalDocId && journalData) {
      taxInvoiceDoc.journal_id = journalDocId;
      if (!existingJournalIds.has(journalDocId)) {
        existingJournalIds.add(journalDocId);
        batch.set(db.collection('Companies').doc(userCompanyCode).collection('JournalEntries').doc(journalDocId), journalData);
        opCount++;
      }
    } else if (journalSkippedReason) {
      taxInvoiceDoc.journal_skipped_reason = journalSkippedReason;
    }

    batch.set(vatDocRef, taxInvoiceDoc, { merge: true });
    opCount++;
    parsedCount++;

    if (opCount - committedCount >= BATCH_CHUNK_SIZE) {
      try {
        await batch.commit();
        committedBatches++;
        committedCount = opCount;
        batch = db.batch();
      } catch (commitErr: any) {
        throw new FallbackProcessingError(
          `청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
          committedCount, committedBatches, parsedCount
        );
      }
    }
  }

  if (opCount > committedCount) {
    try {
      await batch.commit();
      committedBatches++;
      committedCount = opCount;
    } catch (commitErr: any) {
      throw new FallbackProcessingError(
        `마지막 청크 #${committedBatches + 1} 커밋 실패: ${commitErr.message || commitErr} (${committedBatches}개 청크, ${committedCount}건 커밋 후 실패, 부분 반영됨)`,
        committedCount, committedBatches, parsedCount
      );
    }
  }

  if (parsedCount === 0) throw new Error(`PARSE_EMPTY: [${fileName}] 파싱 가능한 세금계산서 데이터가 없습니다. 파일 형식을 확인해주세요.`);
  return { success: true, parsedCount, journal_skipped: journalSkippedCount };
}
