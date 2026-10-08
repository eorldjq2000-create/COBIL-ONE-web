import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { CreateFixedAssetSchema, type CreateFixedAssetInput } from '@/lib/finance/fixedAssets/fixedAsset.schema';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { docBranchUid, BranchForbiddenError } from '@/lib/branch/docBranch';
import { isCompanyWide, allowedBranchUids, branchScope, normalizeBranchValue, type BranchUser } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { toKstDateTimeString } from '@/lib/kst';
import {
  FixedAssetConflictError,
  FixedAssetLockedError,
  FixedAssetNotFoundError,
  FixedAssetStoreError,
} from './fixedAssetErrors';

export interface FixedAssetRecord extends CreateFixedAssetInput {
  id: string;
  asset_no: string;
  accumulated_depreciation: number;
  book_value: number;
  year_start_book_value: number;
  last_dep_month: string | null;
  status: 'ACTIVE' | 'FULLY_DEPRECIATED' | 'DISPOSED';
  disposed_at: string | null;
  disposal_proceeds: number | null;
  disposal_journal_id: string | null;
  is_deleted: boolean;
  branch_uid: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  request_hash?: string | null;
}

export interface CreateAssetOptions {
  company_code: string;
  input: unknown;
  actor: BranchUser & { uid?: string; id?: string };
  transaction: Transaction;
  db: Firestore;
  id?: string;
  request_hash?: string | null;
}

export async function createAsset(opts: CreateAssetOptions): Promise<FixedAssetRecord> {
  const { company_code, input, actor, transaction, db, id, request_hash } = opts;
  const parsed = CreateFixedAssetSchema.parse(input);

  if (parsed.acquisition_journal_id) {
    const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc(parsed.acquisition_journal_id);
    const journalSnap = await transaction.get(journalRef);
    if (!journalSnap.exists) {
      throw new FixedAssetStoreError('존재하지 않는 취득 전표입니다.', 'JOURNAL_NOT_FOUND', 400);
    }
  }

  const asset_no = await generateDocNumber({ company_code, prefix: 'FA', transaction });
  const branch_uid = docBranchUid({ actor });
  const book_value = parsed.cost - (parsed.opening_accumulated ?? 0);
  const now = toKstDateTimeString();
  const docRef = id
    ? db.collection('Companies').doc(company_code).collection('FixedAssets').doc(id)
    : db.collection('Companies').doc(company_code).collection('FixedAssets').doc();

  const record: FixedAssetRecord = {
    ...parsed,
    id: docRef.id,
    asset_no,
    asset_account_code: '212',
    dep_start_month: parsed.dep_start_month || parsed.acquired_at.slice(0, 7),
    residual_value: parsed.residual_value ?? 0,
    opening_accumulated: parsed.opening_accumulated ?? 0,
    accumulated_depreciation: parsed.opening_accumulated ?? 0,
    book_value,
    year_start_book_value: book_value,
    last_dep_month: null,
    status: 'ACTIVE',
    department_id: parsed.department_id ?? null,
    acquisition_journal_id: parsed.acquisition_journal_id ?? null,
    memo: parsed.memo ?? null,
    disposed_at: null,
    disposal_proceeds: null,
    disposal_journal_id: null,
    is_deleted: false,
    branch_uid,
    created_by: actor.uid || actor.id || '',
    created_at: now,
    updated_at: now,
    request_hash: request_hash ?? null,
  };

  transaction.set(docRef, record);
  return record;
}

export async function listAssets(opts: {
  company_code: string;
  actor: BranchUser;
  db: Firestore;
}): Promise<FixedAssetRecord[]> {
  const { company_code, actor, db } = opts;
  const snap = await db
    .collection('Companies')
    .doc(company_code)
    .collection('FixedAssets')
    .orderBy('created_at', 'desc')
    .limit(200)
    .get();

  const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FixedAssetRecord, 'id'>) }));
  const activeDocs = docs.filter((d) => !d.is_deleted);
  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(actor, switchOn);
  return filterByScope(activeDocs, scope);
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

export async function updateAsset(opts: {
  company_code: string;
  id: string;
  input: unknown;
  actor: BranchUser & { uid?: string; id?: string };
  transaction: Transaction;
  db: Firestore;
}): Promise<FixedAssetRecord> {
  const { company_code, id, input, actor, transaction, db } = opts;
  const assetRef = db.collection('Companies').doc(company_code).collection('FixedAssets').doc(id);
  const snap = await transaction.get(assetRef);
  if (!snap.exists) throw new FixedAssetNotFoundError();

  const asset = snap.data() as FixedAssetRecord;
  if (asset.is_deleted || asset.status === 'DISPOSED') {
    throw new FixedAssetConflictError('삭제되었거나 처분된 자산은 수정할 수 없습니다.');
  }

  const switchOn = await readBranchSwitch(db, company_code);
  assertBranchAccess(asset, actor, switchOn);

  const rawInput = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  if (asset.last_dep_month != null) {
    const allowed = new Set(['name', 'category', 'department_id', 'memo']);
    for (const k of Object.keys(rawInput)) {
      if (!allowed.has(k) && rawInput[k] !== undefined) {
        throw new FixedAssetLockedError();
      }
    }
  }

  const updates: Record<string, unknown> = { updated_at: toKstDateTimeString() };
  if (typeof rawInput.name === 'string') updates.name = rawInput.name.trim();
  if (typeof rawInput.category === 'string') updates.category = rawInput.category.trim();
  if (rawInput.department_id !== undefined) updates.department_id = rawInput.department_id ?? null;
  if (rawInput.memo !== undefined) updates.memo = rawInput.memo ?? null;

  if (asset.last_dep_month == null && typeof rawInput.cost === 'number' && Number.isSafeInteger(rawInput.cost) && rawInput.cost > 0) {
    updates.cost = rawInput.cost;
    const opening = asset.opening_accumulated ?? 0;
    updates.book_value = rawInput.cost - opening;
    updates.year_start_book_value = rawInput.cost - opening;
  }

  transaction.update(assetRef, updates);
  return { ...asset, ...updates } as FixedAssetRecord;
}

export async function softDelete(opts: {
  company_code: string;
  id: string;
  actor: BranchUser & { uid?: string; id?: string };
  transaction: Transaction;
  db: Firestore;
}): Promise<void> {
  const { company_code, id, actor, transaction, db } = opts;
  const assetRef = db.collection('Companies').doc(company_code).collection('FixedAssets').doc(id);
  const snap = await transaction.get(assetRef);
  if (!snap.exists) throw new FixedAssetNotFoundError();

  const asset = snap.data() as FixedAssetRecord;
  const switchOn = await readBranchSwitch(db, company_code);
  assertBranchAccess(asset, actor, switchOn);

  if (asset.status === 'DISPOSED') {
    throw new FixedAssetConflictError('USE_DISPOSAL: 이미 처분된 자산입니다.', 'USE_DISPOSAL', 409);
  }
  if (asset.last_dep_month != null) {
    throw new FixedAssetConflictError('USE_DISPOSAL: 감가상각 이력이 있는 자산은 삭제할 수 없습니다. 처분 기능을 사용하십시오.', 'USE_DISPOSAL', 409);
  }

  transaction.update(assetRef, { is_deleted: true, updated_at: toKstDateTimeString() });
}
