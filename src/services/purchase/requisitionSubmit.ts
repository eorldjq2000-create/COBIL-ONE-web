import type { Firestore } from 'firebase-admin/firestore';
import { checkModuleEntitlement } from '@/lib/moduleEntitlement';
import { approvalService } from '@/services/approval.service';
import { toKstDateTimeString } from '@/lib/kst';
import { RequisitionError } from './requisitionTypes';
import type { PurchaseRequestDoc } from './requisitionTypes';

export async function submitPurchaseRequest(params: {
  db: Firestore;
  company_code: string;
  id: string;
  uid: string;
  approval_line?: any[];
}): Promise<{ approval_id: string; status: string }> {
  const { db, company_code, id, uid, approval_line } = params;
  const docRef = db.collection('Companies').doc(company_code).collection('PurchaseRequests').doc(id);
  const snap = await docRef.get();
  if (!snap.exists) throw new RequisitionError('구매요청서를 찾을 수 없습니다.', 404);

  const doc = snap.data() as PurchaseRequestDoc;
  if (doc.created_by !== uid) throw new RequisitionError('상신 권한이 없습니다.', 403);

  if (doc.status === 'PENDING_APPROVAL' && doc.approval_id) {
    return { approval_id: doc.approval_id, status: 'PENDING_APPROVAL' };
  }
  if (doc.status !== 'DRAFT') throw new RequisitionError('DRAFT 상태만 상신할 수 있습니다.', 409);

  const entitlement = await checkModuleEntitlement(company_code, 'approval');
  if (!entitlement?.allowed) {
    throw new RequisitionError('APPROVAL_MODULE_REQUIRED', 409);
  }

  const nextSeq = await db.runTransaction(async (tx) => {
    const currentSnap = await tx.get(docRef);
    if (!currentSnap.exists) throw new RequisitionError('구매요청서를 찾을 수 없습니다.', 404);
    const data = currentSnap.data() as PurchaseRequestDoc;
    if (data.created_by !== uid) throw new RequisitionError('상신 권한이 없습니다.', 403);
    if (data.status !== 'DRAFT') throw new RequisitionError('DRAFT 상태만 상신할 수 있습니다.', 409);
    const seq = (typeof data.submit_seq === 'number' ? data.submit_seq : 0) + 1;
    tx.update(docRef, { submit_seq: seq, updated_at: toKstDateTimeString() });
    return seq;
  });

  const contentText = (doc.items || [])
    .map((it, idx) => {
      const spec = it.spec ? ` (${it.spec})` : '';
      const price = typeof it.est_price === 'number' ? ` [단가: ${it.est_price}원]` : '';
      return `${idx + 1}. ${it.item_name}${spec} - ${it.quantity}개${price}`;
    })
    .join('\n');
  const fullContent = `[구매요청서]\n사유: ${doc.reason || '-'}\n필요기한: ${doc.needed_by}\n\n[품목목록]\n${contentText}`;

  let totalEstAmount: number | null = null;
  const itemsWithPrice = (doc.items || []).filter((it) => typeof it.est_price === 'number');
  if (itemsWithPrice.length > 0) {
    totalEstAmount = itemsWithPrice.reduce((sum, it) => sum + (it.est_price || 0) * it.quantity, 0);
  }

  const idempotencyKey = `pr-${id}-${nextSeq}`;
  const approvalRes = await approvalService.createRequest(
    company_code,
    {
      doc_type: '구매요청서',
      title: doc.title,
      content: fullContent,
      amount: totalEstAmount,
      approval_line,
      idempotency_key: idempotencyKey,
    },
    uid
  );

  await docRef.update({
    status: 'PENDING_APPROVAL',
    approval_id: approvalRes.id,
    submitted_at: toKstDateTimeString(),
  });

  return { approval_id: approvalRes.id, status: 'PENDING_APPROVAL' };
}
