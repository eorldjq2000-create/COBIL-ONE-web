/**
 * lotOffRequests.ts
 * LOT 관리·식품 끄기 요청 및 승인 서비스 (D17 / §11 L2)
 */

import { FieldValue } from 'firebase-admin/firestore';
import { countActiveAdmins, isUserActiveAdmin } from '@/lib/inventory/lots/adminCount';
import { performLotOffCheck } from '@/lib/inventory/lots/lotOffCheck';
import { logAuditAction } from '@/utils/auditLogger';

function throwErr(msg: string, status: number, reasons?: any): never {
  const err: any = new Error(msg);
  err.status = status; err.code = msg;
  if (reasons) err.reasons = reasons;
  throw err;
}

export interface CreateLotOffRequestPayload {
  list_id: string;
  item_id: string;
  change: 'LOT_OFF' | 'FOOD_OFF';
}

export async function createLotOffRequest(
  db: any,
  actor: any,
  payload: CreateLotOffRequestPayload
): Promise<{ request_id: string }> {
  const cc = actor.company_code;
  const { list_id, item_id, change } = payload;
  if (change !== 'LOT_OFF' && change !== 'FOOD_OFF') throwErr('INVALID_CHANGE_TYPE', 400);

  // 1. 활성 대표·관리자 수 검사 (1인 회사는 끄기 요청 불가)
  const adminCount = await countActiveAdmins(db, cc);
  if (adminCount < 2) throwErr('LOT_OFF_SINGLE_ADMIN', 403);

  // 2. 타겟 품목 및 전 창고 동일 SKU 품목 조회
  const targetRef = db.collection('Companies').doc(cc).collection('Lists').doc(list_id).collection('Items').doc(item_id);
  const targetSnap = await targetRef.get();
  if (!targetSnap.exists) throwErr('ITEM_NOT_FOUND', 404);

  const targetData = targetSnap.data() || {};
  const matchingItems: any[] = [];
  const skuCode = targetData.sku_code;

  if (skuCode) {
    const listsSnap = await db.collection('Companies').doc(cc).collection('Lists').get();
    for (const listDoc of listsSnap.docs || []) {
      const q = db.collection('Companies').doc(cc).collection('Lists').doc(listDoc.id).collection('Items').where('sku_code', '==', skuCode);
      const itemSnaps = await q.get();
      for (const itDoc of itemSnaps.docs || []) {
        matchingItems.push({ id: itDoc.id, list_id: listDoc.id, ...itDoc.data() });
      }
    }
  } else {
    matchingItems.push({ id: item_id, list_id, ...targetData });
  }

  // 3. D17 조건 검증
  const checkResult = await performLotOffCheck(db, cc, matchingItems);
  if (checkResult.blocked) throwErr('LOT_OFF_BLOCKED', 409, checkResult.reasons);

  // 4. 통과 시 요청 문서 생성 (PENDING)
  const reqRef = db.collection('Companies').doc(cc).collection('LotSettingRequests').doc();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await reqRef.set({
    request_id: reqRef.id,
    company_code: cc,
    list_id,
    item_id,
    sku_code: skuCode || '',
    item_name: targetData.item_name || '',
    change,
    status: 'PENDING',
    admin_count_at_request: adminCount,
    requested_by: actor.uid,
    requested_by_name: actor.name || actor.userName || '',
    created_at: FieldValue.serverTimestamp(),
    expires_at: expiresAt,
  });

  return { request_id: reqRef.id };
}

export async function approveLotOffRequest(
  db: any,
  actor: any,
  requestId: string
): Promise<{ updated: number }> {
  const cc = actor.company_code;

  return await db.runTransaction(async (t: any) => {
    // 1. 요청 문서 읽기
    const reqRef = db.collection('Companies').doc(cc).collection('LotSettingRequests').doc(requestId);
    const reqSnap = await t.get(reqRef);
    if (!reqSnap.exists) throwErr('REQUEST_NOT_FOUND', 404);

    const reqData = reqSnap.data() || {};
    if (reqData.status !== 'PENDING') throwErr('INVALID_REQUEST_STATUS', 409);

    const expiresAt = reqData.expires_at?.toDate ? reqData.expires_at.toDate() : (reqData.expires_at ? new Date(reqData.expires_at) : null);
    if (expiresAt && expiresAt.getTime() < Date.now()) throwErr('REQUEST_EXPIRED', 409);

    if (reqData.requested_by === actor.uid) throwErr('SECOND_APPROVER_REQUIRED', 403);

    // 2. 승인자 현재 역할 및 활성 관리자 수 재확인
    const approverSnap = await t.get(db.collection('Users').doc(actor.uid));
    if (!isUserActiveAdmin(approverSnap.data())) throwErr('LOT_OFF_APPROVER_INVALID', 409);

    const currentAdmins = await countActiveAdmins(db, cc, t);
    if (currentAdmins < 2) throwErr('LOT_OFF_APPROVER_INVALID', 409);

    // 3. 대상 품목들 읽기
    const itemsToUpdate: Array<{ ref: any; data: any }> = [];
    const skuCode = reqData.sku_code;

    if (skuCode) {
      const listsSnap = await t.get(db.collection('Companies').doc(cc).collection('Lists'));
      for (const listDoc of listsSnap.docs || []) {
        const q = db.collection('Companies').doc(cc).collection('Lists').doc(listDoc.id).collection('Items').where('sku_code', '==', skuCode);
        const itemSnaps = await t.get(q);
        for (const itDoc of itemSnaps.docs || []) {
          itemsToUpdate.push({ ref: itDoc.ref, data: { id: itDoc.id, list_id: listDoc.id, ...itDoc.data() } });
        }
      }
    } else {
      const itRef = db.collection('Companies').doc(cc).collection('Lists').doc(reqData.list_id).collection('Items').doc(reqData.item_id);
      const itSnap = await t.get(itRef);
      if (itSnap.exists) itemsToUpdate.push({ ref: itRef, data: { id: itSnap.id, list_id: reqData.list_id, ...itSnap.data() } });
    }

    // 4. D17 재점검 (막히면 409, 요청 PENDING 유지, 쓰기 0)
    const checkResult = await performLotOffCheck(db, cc, itemsToUpdate.map((it) => it.data), t);
    if (checkResult.blocked) throwErr('LOT_OFF_BLOCKED', 409, checkResult.reasons);

    // 5. 쓰기: 플래그 끄기 + 요청 APPROVED 갱신
    for (const item of itemsToUpdate) {
      if (reqData.change === 'LOT_OFF') {
        t.update(item.ref, { lot_tracked: false, is_food: false, updated_at: FieldValue.serverTimestamp() });
      } else {
        t.update(item.ref, { is_food: false, updated_at: FieldValue.serverTimestamp() });
      }
    }

    t.update(reqRef, {
      status: 'APPROVED',
      approved_by: actor.uid,
      approved_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    logAuditAction(t, db, {
      company_code: cc,
      branchCode: actor.branch_code || 'HQ',
      uid: actor.uid,
      name: actor.name || actor.userName || '관리자',
      rank: actor.rank || '사원',
      module: 'LotSettings',
      action: 'UPDATE',
      documentId: requestId,
      beforeData: null,
      afterData: { change: reqData.change, approved_by: actor.uid },
    });

    return { updated: itemsToUpdate.length };
  });
}
