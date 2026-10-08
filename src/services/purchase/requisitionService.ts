import type { Firestore } from 'firebase-admin/firestore';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { generateDocNumber } from '@/lib/counters/docCounters';
import { docBranchUid } from '@/lib/branch/docBranch';
import { toKstDateTimeString } from '@/lib/kst';
import {
  deriveEffectiveStatus,
  RequisitionError,
  type CreatePurchaseRequestInput,
  type UpdatePurchaseRequestInput,
  type PurchaseRequestDoc,
  type PurchaseRequestItem,
} from './requisitionTypes';

export {
  deriveEffectiveStatus,
  RequisitionError,
  PurchaseRequestItemSchema,
  CreatePurchaseRequestSchema,
  UpdatePurchaseRequestSchema,
  type CreatePurchaseRequestInput,
  type UpdatePurchaseRequestInput,
  type PurchaseRequestDoc,
  type PurchaseRequestItem,
  type RequisitionEffectiveStatus,
} from './requisitionTypes';

export { submitPurchaseRequest } from './requisitionSubmit';
export { getPurchaseRequests, getPurchaseRequestById } from './requisitionQuery';

export async function validateAndEnrichItems(
  db: Firestore,
  company_code: string,
  items: PurchaseRequestItem[]
): Promise<PurchaseRequestItem[]> {
  const companyItems = await listCompanyItems(db, company_code);
  const result: PurchaseRequestItem[] = [];

  for (const item of items) {
    const matched = companyItems.find((ci) => ci.id === item.item_id);
    if (!matched || matched.data.is_deleted === true) {
      throw new RequisitionError(`존재하지 않는 품목입니다: ${item.item_id}`, 400, 'ITEM_NOT_FOUND');
    }
    const serverName = (matched.data.item_name || matched.data.name || '품목') as string;
    result.push({
      ...item,
      item_name: serverName,
      spec: item.spec || (matched.data.spec as string | undefined) || '',
    });
  }
  return result;
}

export async function createPurchaseRequest(params: {
  db: Firestore;
  company_code: string;
  idempotencyKey: string;
  payload: CreatePurchaseRequestInput;
  user: any;
  uid: string;
}): Promise<{ doc: PurchaseRequestDoc; idempotent: boolean }> {
  const { db, company_code, idempotencyKey, payload, user, uid } = params;
  const docId = `PR_${idempotencyKey}`;
  const docRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(docId);

  const existing = await docRef.get();
  if (existing.exists) {
    const data = existing.data() as PurchaseRequestDoc;
    return { doc: { ...data, id: existing.id }, idempotent: true };
  }

  const enrichedItems = await validateAndEnrichItems(db, company_code, payload.items);
  const pr_number = await generateDocNumber({ company_code, prefix: 'PR' });
  const branch_uid = docBranchUid({ actor: user });

  const newDoc: PurchaseRequestDoc = {
    id: docId,
    pr_number,
    title: payload.title,
    reason: payload.reason || '',
    needed_by: payload.needed_by,
    items: enrichedItems,
    status: 'DRAFT',
    submit_seq: 0,
    approval_id: null,
    rfq_id: null,
    po_id: null,
    department_id: user?.department_id || null,
    requester_name: user?.user_name || user?.name || '',
    branch_uid,
    created_by: uid,
    created_at: toKstDateTimeString(),
  };

  await docRef.set(newDoc);
  return { doc: newDoc, idempotent: false };
}

export async function updatePurchaseRequest(params: {
  db: Firestore;
  company_code: string;
  id: string;
  payload: UpdatePurchaseRequestInput;
  uid: string;
}): Promise<PurchaseRequestDoc> {
  const { db, company_code, id, payload, uid } = params;
  const docRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new RequisitionError('구매요청서를 찾을 수 없습니다.', 404);

  const current = snap.data() as PurchaseRequestDoc;
  if (current.created_by !== uid) throw new RequisitionError('수정 권한이 없습니다.', 403);
  if (current.status !== 'DRAFT') throw new RequisitionError('DRAFT 상태만 수정할 수 있습니다.', 409);

  const updates: Partial<PurchaseRequestDoc> = { updated_at: toKstDateTimeString() };
  if (payload.title !== undefined) updates.title = payload.title;
  if (payload.reason !== undefined) updates.reason = payload.reason;
  if (payload.needed_by !== undefined) updates.needed_by = payload.needed_by;
  if (payload.items !== undefined) {
    updates.items = await validateAndEnrichItems(db, company_code, payload.items);
  }

  await docRef.update(updates);
  return { ...current, ...updates, id };
}

export async function cancelPurchaseRequest(params: {
  db: Firestore;
  company_code: string;
  id: string;
  uid: string;
  isWarehouseManager: boolean;
}): Promise<void> {
  const { db, company_code, id, uid, isWarehouseManager } = params;
  const docRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new RequisitionError('구매요청서를 찾을 수 없습니다.', 404);

  const doc = snap.data() as PurchaseRequestDoc;
  let effectiveStatus = doc.status as string;
  if (doc.approval_id) {
    const appSnap = await db.collection('Companies').doc(company_code).collection('Approvals').doc(doc.approval_id).get();
    effectiveStatus = deriveEffectiveStatus(doc.status, appSnap.exists ? appSnap.data() : null, true);
  }

  const isOwnerDraft = doc.status === 'DRAFT' && doc.created_by === uid;
  const isManagerApproved = isWarehouseManager && effectiveStatus === 'APPROVED';

  if (!isOwnerDraft && !isManagerApproved) {
    throw new RequisitionError('취소 권한이 없습니다.', 403);
  }

  await docRef.update({
    status: 'CANCELED',
    canceled_by: uid,
    canceled_at: toKstDateTimeString(),
    updated_at: toKstDateTimeString(),
  });
}
