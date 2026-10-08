import type { Firestore } from 'firebase-admin/firestore';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import {
  deriveEffectiveStatus,
  RequisitionError,
  type PurchaseRequestDoc,
} from './requisitionTypes';

export async function getPurchaseRequests(params: {
  db: Firestore;
  company_code: string;
  user: any;
  uid: string;
  isWarehouseManager: boolean;
}): Promise<PurchaseRequestDoc[]> {
  const { db, company_code, user, uid, isWarehouseManager } = params;
  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(user, switchOn);

  const snapshot = await db
    .collection('Companies')
    .doc(company_code)
    .collection('PurchaseRequests')
    .orderBy('created_at', 'desc')
    .limit(100)
    .get();

  let docs: PurchaseRequestDoc[] = snapshot.docs.map((d) => ({
    ...(d.data() as PurchaseRequestDoc),
    id: d.id,
  }));

  if (isWarehouseManager) {
    docs = filterByScope(docs, scope);
  } else {
    docs = docs.filter((d) => d.created_by === uid);
  }

  const approvalIds = Array.from(new Set(docs.map((d) => d.approval_id).filter(Boolean))) as string[];
  const approvalMap = new Map<string, any>();
  if (approvalIds.length > 0 && typeof (db as any).getAll === 'function') {
    const refs = approvalIds.map((aId) =>
      db.collection('Companies').doc(company_code).collection('Approvals').doc(aId)
    );
    const appSnaps = await db.getAll(...refs);
    for (const appSnap of appSnaps) {
      if (appSnap.exists) {
        approvalMap.set(appSnap.id, appSnap.data());
      }
    }
  }

  return docs.map((d) => {
    const appDoc = d.approval_id ? approvalMap.get(d.approval_id) : null;
    return {
      ...d,
      effectiveStatus: deriveEffectiveStatus(d.status, appDoc, Boolean(d.approval_id)),
    };
  });
}

export async function getPurchaseRequestById(params: {
  db: Firestore;
  company_code: string;
  id: string;
  user: any;
  uid: string;
  isWarehouseManager: boolean;
}): Promise<PurchaseRequestDoc> {
  const { db, company_code, id, user, uid, isWarehouseManager } = params;
  const docRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new RequisitionError('구매요청서를 찾을 수 없습니다.', 404);

  const doc = snap.data() as PurchaseRequestDoc;
  const switchOn = await readBranchSwitch(db, company_code);
  const scope = branchScope(user, switchOn);

  const isOwner = doc.created_by === uid;
  const canSeeAsManager = isWarehouseManager && filterByScope([doc], scope).length > 0;
  if (!isOwner && !canSeeAsManager) {
    throw new RequisitionError('열람 권한이 없습니다.', 403);
  }

  let appDoc = null;
  if (doc.approval_id) {
    const appSnap = await db.collection('Companies').doc(company_code).collection('Approvals').doc(doc.approval_id).get();
    if (appSnap.exists) appDoc = appSnap.data();
  }

  return {
    ...doc,
    id: snap.id,
    effectiveStatus: deriveEffectiveStatus(doc.status, appDoc, Boolean(doc.approval_id)),
  };
}
