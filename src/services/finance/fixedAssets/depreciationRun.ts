import type { Firestore } from 'firebase-admin/firestore';
import { toKstYearMonth, toKstDateTimeString } from '@/lib/kst';
import { docBranchUid } from '@/lib/branch/docBranch';
import { branchScope, type BranchUser } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { assertMonthOpen, AccountingMonthLockedError } from '@/lib/finance/monthLock';
import { nextMonth, lastDayOfMonth, monthlyDepreciation } from '@/lib/finance/fixedAssets/schedule';
import { buildDepreciationLines } from '@/lib/finance/fixedAssets/journals';
import { FixedAssetStoreError } from './fixedAssetErrors';
import type { FixedAssetRecord } from './fixedAssetStore';

export interface RunMonthlyDepreciationOptions {
  db: Firestore;
  cc: string;
  month: string;
  actor: BranchUser & { uid?: string; id?: string };
  limit?: number;
}
export interface SkippedDepreciation {
  asset: string;
  reason: 'MONTH_LOCKED';
  month: string;
}
export interface RunMonthlyDepreciationResult {
  processed: number;
  skipped: SkippedDepreciation[];
  remaining: number;
  journals: string[];
}

export async function runMonthlyDepreciation(opts: RunMonthlyDepreciationOptions): Promise<RunMonthlyDepreciationResult> {
  const { db, cc, month, actor } = opts;
  if (!month || typeof month !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month.trim())) {
    throw new FixedAssetStoreError('유효한 월 형식(YYYY-MM)이어야 합니다.', 'INVALID_MONTH_FORMAT', 400);
  }
  const normalizedMonth = month.trim();
  if (normalizedMonth > toKstYearMonth()) {
    throw new FixedAssetStoreError('미래 월의 감가상각은 실행할 수 없습니다.', 'FUTURE_MONTH_NOT_ALLOWED', 400);
  }

  const limit = opts.limit ?? 100;
  const snap = await db.collection('Companies').doc(cc).collection('FixedAssets')
    .where('status', '==', 'ACTIVE').limit(limit + 1).get();

  const allActive = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FixedAssetRecord, 'id'>) }))
    .filter((a) => !a.is_deleted && a.status === 'ACTIVE');

  const needsDep = allActive.filter((a) => !a.last_dep_month || a.last_dep_month < normalizedMonth);
  const switchOn = await readBranchSwitch(db, cc);
  const scopedAssets = filterByScope(needsDep, branchScope(actor, switchOn));
  const remaining = Math.max(0, scopedAssets.length - limit);
  const targetAssets = scopedAssets.slice(0, limit);

  const postingMode = await getPostingMode(db, cc);
  const journalStatus = resolveEntryStatus(postingMode, 'AUTO');
  let processedCount = 0;
  const allSkipped: SkippedDepreciation[] = [];
  const allJournals: string[] = [];

  for (const target of targetAssets) {
    const assetRef = db.collection('Companies').doc(cc).collection('FixedAssets').doc(target.id);
    const assetResult = await db.runTransaction(async (tx) => {
      const assetSnap = await tx.get(assetRef);
      if (!assetSnap.exists) return null;
      const asset = { id: assetSnap.id, ...(assetSnap.data() as Omit<FixedAssetRecord, 'id'>) };
      if (asset.is_deleted || asset.status !== 'ACTIVE') return null;

      const startMonth = asset.last_dep_month ? nextMonth(asset.last_dep_month) : (asset.dep_start_month || asset.acquired_at.slice(0, 7));
      if (startMonth > normalizedMonth) return { processed: false, skipped: [], journals: [] };

      const candidateMonths: string[] = [];
      for (let cur = startMonth; cur <= normalizedMonth; cur = nextMonth(cur)) candidateMonths.push(cur);

      const openMonths: string[] = [];
      const skippedList: SkippedDepreciation[] = [];
      for (const ym of candidateMonths) {
        const depDocRef = db.collection('Companies').doc(cc).collection('FixedAssetDepreciations').doc(`${asset.id}_${ym}`);
        const depSnap = await tx.get(depDocRef);
        if (depSnap.exists) continue;
        try {
          await assertMonthOpen(db as any, cc, ym, tx as any);
          openMonths.push(ym);
        } catch (lockErr) {
          if (lockErr instanceof AccountingMonthLockedError) {
            skippedList.push({ asset: asset.id, reason: 'MONTH_LOCKED', month: ym });
            break;
          }
          throw lockErr;
        }
      }
      if (openMonths.length === 0) return { processed: false, skipped: skippedList, journals: [] };

      let currentAcc = asset.accumulated_depreciation ?? asset.opening_accumulated ?? 0;
      let currentBv = asset.book_value ?? (asset.cost - currentAcc);
      let lastDep = asset.last_dep_month;
      let yearStartBv = asset.year_start_book_value ?? currentBv;
      let assetStatus: FixedAssetRecord['status'] = asset.status;
      const createdJournals: string[] = [];
      const effectiveSalvage = (asset.residual_value ?? 0) > 0 ? asset.residual_value! : (asset.method === 'DECLINING_BALANCE' ? 1000 : 0);

      for (const ym of openMonths) {
        const { amount, yearStartBookValue } = monthlyDepreciation(asset, ym);
        yearStartBv = yearStartBookValue;
        lastDep = ym;
        if (amount > 0) {
          const newAcc = currentAcc + amount;
          const newBv = currentBv - amount;
          const jId = `JOURNAL_DEP_${asset.id}_${ym}`;
          const depDocRef = db.collection('Companies').doc(cc).collection('FixedAssetDepreciations').doc(`${asset.id}_${ym}`);
          const journalRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc(jId);

          tx.set(depDocRef, {
            asset_id: asset.id, month: ym, amount, accumulated_after: newAcc, book_value_after: newBv,
            journal_id: jId, journal_status: journalStatus, branch_uid: docBranchUid({ source: asset }),
            created_by: actor.uid || actor.id || '', created_at: toKstDateTimeString(),
          });
          tx.set(journalRef, {
            type: 'MANUAL', date: lastDayOfMonth(ym), description: `${asset.name} 감가상각 전표 (${ym})`,
            total_amount: amount, lines: buildDepreciationLines(amount), status: journalStatus,
            source: 'FIXED_ASSET_DEP', source_doc_id: asset.id, branch_uid: docBranchUid({ source: asset }),
            created_by: actor.uid || actor.id || '', created_at: toKstDateTimeString(),
          });
          createdJournals.push(jId);
          currentAcc = newAcc;
          currentBv = newBv;
        }
        if (currentBv <= effectiveSalvage) assetStatus = 'FULLY_DEPRECIATED';
      }

      tx.update(assetRef, {
        last_dep_month: lastDep, accumulated_depreciation: currentAcc, book_value: currentBv,
        year_start_book_value: yearStartBv, status: assetStatus, updated_at: toKstDateTimeString(),
      });
      return { processed: createdJournals.length > 0, skipped: skippedList, journals: createdJournals };
    });

    if (assetResult) {
      if (assetResult.processed) processedCount++;
      allSkipped.push(...assetResult.skipped);
      allJournals.push(...assetResult.journals);
    }
  }

  return { processed: processedCount, skipped: allSkipped, remaining, journals: allJournals };
}
