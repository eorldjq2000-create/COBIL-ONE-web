import type { Firestore } from 'firebase-admin/firestore';
import crypto from 'crypto';
import { PurchaseService } from '@/services/purchase.service';
import { listCompanyItems } from '@/lib/inventory/companyItems';

export interface ConvertOrderRequestParams {
  db: Firestore;
  company_code: string;
  requestId: string;
  vendorId?: string;
  expectedDate?: string;
  uid: string;
  userBranch?: string | null;
}

export type ConvertOrderRequestResult =
  | { success: true; status: 200; body: { success?: true; idempotent?: true; poId: string } }
  | { success: false; status: number; body: { error: string; message?: string } };

export async function convertOrderRequest(
  params: ConvertOrderRequestParams
): Promise<ConvertOrderRequestResult> {
  const { db, company_code, requestId, vendorId, expectedDate, uid, userBranch } = params;

  if (!vendorId || typeof vendorId !== 'string' || !vendorId.trim()) {
    return { success: false, status: 400, body: { error: 'vendorId is required' } };
  }
  if (!expectedDate || typeof expectedDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDate)) {
    return { success: false, status: 400, body: { error: 'expectedDate YYYY-MM-DD 형식이어야 합니다.' } };
  }

  const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(vendorId.trim());
  const clientSnap = await clientRef.get();
  if (!clientSnap.exists || clientSnap.data()?.is_deleted === true) {
    return { success: false, status: 400, body: { error: '거래처를 찾을 수 없습니다.' } };
  }
  const clientData = clientSnap.data()!;

  const reqRef = db.collection('Companies').doc(company_code).collection('OrderRequests').doc(requestId);
  const reqSnap = await reqRef.get();
  if (!reqSnap.exists) {
    return { success: false, status: 404, body: { error: 'Order request not found' } };
  }
  const reqData = reqSnap.data()!;
  if (reqData.status === 'CONVERTED') {
    return { success: true, status: 200, body: { idempotent: true, poId: reqData.po_id || '' } };
  }

  const qty = Number(reqData.quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    return { success: false, status: 400, body: { error: 'INVALID_QUANTITY' } };
  }

  const companyItems = await listCompanyItems(db, company_code);
  let matched = companyItems.find(it => it.id === reqData.item_id || it.data.item_id === reqData.item_id);
  if (!matched && reqData.sku_code) {
    matched = companyItems.find(it => it.data.sku_code === reqData.sku_code);
  }
  if (!matched) {
    return { success: false, status: 400, body: { error: '품목 단가를 찾을 수 없습니다.' } };
  }
  const rawPrice = matched.data.purchase_price ?? matched.data.cost_price ?? matched.data.price;
  if (rawPrice === undefined || rawPrice === null || rawPrice === '' || isNaN(Number(rawPrice)) || Number(rawPrice) < 0) {
    return { success: false, status: 400, body: { error: '품목 단가를 찾을 수 없습니다.' } };
  }
  const price = Math.round(Number(rawPrice));

  type PreemptOutcome =
    | { type: 'ALREADY_CONVERTED'; poId: string }
    | { type: 'CONFLICT'; error: string }
    | { type: 'PREEMPTED'; convertKey: string };

  const preempt = await db.runTransaction(async (tx: FirebaseFirestore.Transaction): Promise<PreemptOutcome> => {
    const snap = await tx.get(reqRef);
    if (!snap.exists) return { type: 'CONFLICT', error: 'Order request not found' };
    const data = snap.data()!;
    if (data.status === 'CONVERTED') return { type: 'ALREADY_CONVERTED', poId: data.po_id || '' };
    if (data.status === 'PENDING') {
      const convertKey = data.convert_key || crypto.randomUUID();
      tx.update(reqRef, {
        status: 'CONVERTING',
        convert_key: convertKey,
        converting_by: uid,
        converting_at: new Date()
      });
      return { type: 'PREEMPTED', convertKey };
    }
    if (data.status === 'CONVERTING') {
      const convAt = data.converting_at?.toDate?.()?.getTime()
        ?? (data.converting_at instanceof Date ? data.converting_at.getTime() : new Date(data.converting_at).getTime())
        ?? 0;
      if (Date.now() - convAt >= 10 * 60 * 1000) {
        const convertKey = data.convert_key || crypto.randomUUID();
        tx.update(reqRef, {
          status: 'CONVERTING',
          convert_key: convertKey,
          converting_by: uid,
          converting_at: new Date()
        });
        return { type: 'PREEMPTED', convertKey };
      }
      return { type: 'CONFLICT', error: 'CONVERT_IN_PROGRESS' };
    }
    return { type: 'CONFLICT', error: 'NOT_PENDING' };
  });

  if (preempt.type === 'ALREADY_CONVERTED') {
    return { success: true, status: 200, body: { idempotent: true, poId: preempt.poId } };
  }
  if (preempt.type === 'CONFLICT') {
    if (preempt.error === 'Order request not found') {
      return { success: false, status: 404, body: { error: preempt.error } };
    }
    return { success: false, status: 409, body: { error: preempt.error } };
  }

  const vendorName = clientData.name || clientData.client_name || reqData.client_name || '거래처';
  const branchId = userBranch || '본사';
  const poPayload = {
    idempotency_key: preempt.convertKey,
    vendor_id: vendorId.trim(),
    vendor_name: vendorName,
    branch_id: branchId,
    expected_date: expectedDate,
    items: [{
      item_id: reqData.item_id,
      item_name: reqData.item_name,
      quantity: qty,
      price
    }]
  };

  let poId: string;
  try {
    poId = await PurchaseService.createOrder(company_code, poPayload as any, uid);
  } catch (orderErr: any) {
    const errMsg = orderErr instanceof Error ? orderErr.message : String(orderErr);
    if (errMsg.includes('Idempotency collision')) {
      return {
        success: false,
        status: 409,
        body: {
          error: 'CONVERT_UNCERTAIN',
          message: '이전 전환 시도에서 발주서가 이미 만들어졌을 수 있습니다. 발주 목록을 확인하세요.'
        }
      };
    }
    await reqRef.update({ status: 'PENDING' });
    const errStatus = typeof orderErr?.status === 'number' ? orderErr.status
      : typeof orderErr?.statusCode === 'number' ? orderErr.statusCode
      : 500;
    if (errStatus >= 400 && errStatus < 500) {
      return { success: false, status: errStatus, body: { error: errMsg || '발주 생성 실패' } };
    }
    return { success: false, status: 500, body: { error: '서버 오류가 발생했습니다.' } };
  }

  await reqRef.update({
    status: 'CONVERTED',
    po_id: poId,
    vendor_id: vendorId.trim(),
    converted_by: uid,
    converted_at: new Date()
  });

  return { success: true, status: 200, body: { success: true, poId } };
}
