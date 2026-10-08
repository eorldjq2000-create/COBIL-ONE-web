import type { Firestore } from 'firebase-admin/firestore';
import { toKstDateTimeString } from '@/lib/kst';
import { docBranchUid, BranchForbiddenError } from '@/lib/branch/docBranch';
import { isCompanyWide, allowedBranchUids, normalizeBranchValue, type BranchUser } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { getPostingMode, resolveEntryStatus } from '@/lib/finance/postingMode';
import { assertStrictKstDate } from '@/lib/finance/strictDate';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { buildDisposalLines } from '@/lib/finance/fixedAssets/journals';
import { ensureDisposalAccounts } from './ensureDisposalAccounts';
import {
  FixedAssetConflictError,
  FixedAssetNotFoundError,
  FixedAssetStoreError,
} from './fixedAssetErrors';
import type { FixedAssetRecord } from './fixedAssetStore';

export interface DisposeAssetOptions {
  db: Firestore;
  company_code: string;
  id: string;
  date: string;
  proceeds: number;
  memo?: string | null;
  actor: BranchUser & { uid?: string; id?: string };
}

export interface DisposeAssetResult {
  status: number;
  asset: FixedAssetRecord;
  journal_id: string;
  idempotent?: boolean;
}

function assertBranchAccess(asset: { branch_uid?: unknown }, actor: BranchUser, switchOn: boolean) {
  if (switchOn && !isCompanyWide(actor)) {
    const docBranch = normalizeBranchValue(asset.branch_uid);
    const allowed = allowedBranchUids(actor);
    if (!docBranch || !allowed.includes(docBranch)) {
      throw new BranchForbiddenError('다른 지점 문서는 수정할 수 없습니다.');
    }
  }
}

export async function disposeAsset(opts: DisposeAssetOptions): Promise<DisposeAssetResult> {
  const { db, company_code, id, date, proceeds, memo, actor } = opts;

  if (!id || typeof id !== 'string') {
    throw new FixedAssetStoreError('자산 ID가 필요합니다.', 'INVALID_ASSET_ID', 400);
  }
  if (!date || typeof date !== 'string') {
    throw new FixedAssetStoreError('처분일자가 필요합니다.', 'INVALID_DISPOSAL_DATE', 400);
  }
  assertStrictKstDate(date.trim());
  const normalizedDate = date.trim();

  if (typeof proceeds !== 'number' || !Number.isSafeInteger(proceeds) || proceeds < 0) {
    throw new FixedAssetStoreError('처분대금은 0 이상의 정수여야 합니다.', 'INVALID_DISPOSAL_PROCEEDS', 400);
  }

  // Ensure accounts 914 and 954 exist OUTSIDE transaction
  await ensureDisposalAccounts(db, company_code);

  const postingMode = await getPostingMode(db, company_code);
  const journalStatus = resolveEntryStatus(postingMode, 'AUTO');
  const switchOn = await readBranchSwitch(db, company_code);

  const assetRef = db.collection('Companies').doc(company_code).collection('FixedAssets').doc(id);
  const journalId = `JOURNAL_DISP_${id}`;
  const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc(journalId);

  const result = await db.runTransaction(async (tx) => {
    // 1. Reads
    const assetSnap = await tx.get(assetRef);
    if (!assetSnap.exists) {
      throw new FixedAssetNotFoundError();
    }
    const asset = { id: assetSnap.id, ...(assetSnap.data() as Omit<FixedAssetRecord, 'id'>) };
    if (asset.is_deleted) {
      throw new FixedAssetConflictError('삭제된 자산은 처분할 수 없습니다.');
    }
    assertBranchAccess(asset, actor, switchOn);

    if (asset.status === 'DISPOSED') {
      const sameDate = asset.disposed_at === normalizedDate;
      const sameProceeds = asset.disposal_proceeds === proceeds;
      const sameMemo = (asset.memo || null) === (memo || null);
      if (sameDate && sameProceeds && sameMemo) {
        return { status: 200, asset, journal_id: asset.disposal_journal_id || journalId, idempotent: true };
      }
      throw new FixedAssetConflictError('ALREADY_DISPOSED: 이미 다른 정보로 처분된 자산입니다.', 'ALREADY_DISPOSED', 409);
    }

    if (asset.status !== 'ACTIVE' && asset.status !== 'FULLY_DEPRECIATED') {
      throw new FixedAssetConflictError('처분할 수 없는 자산 상태입니다.');
    }

    const disposalMonth = normalizedDate.slice(0, 7);
    if (!asset.last_dep_month || asset.last_dep_month < disposalMonth) {
      throw new FixedAssetConflictError(
        'DEP_NOT_CAUGHT_UP: 해당 처분 월까지 감가상각이 완료되어야 처분할 수 있습니다.',
        'DEP_NOT_CAUGHT_UP',
        409
      );
    }

    if (normalizedDate < asset.acquired_at) {
      throw new FixedAssetStoreError('처분일은 취득일 이후여야 합니다.', 'INVALID_DISPOSAL_DATE', 400);
    }

    await assertMonthOpen(db as any, company_code, normalizedDate, tx as any);

    // 2. Writes
    const accumulated = asset.accumulated_depreciation ?? asset.opening_accumulated ?? 0;
    const lines = buildDisposalLines({ cost: asset.cost, accumulated, proceeds });
    const totalDebit = lines.reduce((s, l) => s + l.debit, 0);

    const journalData = {
      type: 'MANUAL',
      date: normalizedDate,
      description: memo ? `${asset.name} 유형자산 처분 전표 - ${memo}` : `${asset.name} 유형자산 처분 전표`,
      total_amount: totalDebit,
      lines,
      status: journalStatus,
      source: 'FIXED_ASSET_DISPOSAL',
      source_doc_id: id,
      branch_uid: docBranchUid({ source: asset }),
      created_by: actor.uid || actor.id || '',
      created_at: toKstDateTimeString(),
    };
    tx.set(journalRef, journalData);

    const assetUpdates: Partial<FixedAssetRecord> = {
      status: 'DISPOSED',
      disposed_at: normalizedDate,
      disposal_proceeds: proceeds,
      disposal_journal_id: journalId,
      memo: memo !== undefined ? (memo ?? null) : (asset.memo ?? null),
      updated_at: toKstDateTimeString(),
    };
    tx.update(assetRef, assetUpdates);

    return {
      status: 200,
      asset: { ...asset, ...assetUpdates } as FixedAssetRecord,
      journal_id: journalId,
      idempotent: false,
    };
  });

  return result;
}
