import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { assertAvailable, QcHoldInsufficientError } from '@/lib/inventory/availableQty';
import { docBranchUid } from '@/lib/branch/docBranch';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { checkInboundCapacity, capacityResponse } from '@/lib/inventory/capacityGuard';
import { assertLotsAllowed, readLotOutCtx, lotPlanFromBody } from '@/lib/inventory/lots/wireLotOut';
import { withLotMismatchMark } from '@/lib/inventory/lots/lotMismatch';

// POST: 지점간 재고 이동 트랜잭션
export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
  }

  const company_code = authResult.userData.company_code;
  const uid = authResult.uid!;
  const userName = authResult.userData.user_name || '관리자';

  if (!company_code) {
    return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
  }

  const adminDb = getAdminDb();

  // 1. canManageWarehouse 서버 권한 검증 (없으면 403)
  const canManage = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
  if (!canManage) {
    return NextResponse.json({ error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' }, { status: 403 });
  }

  try {
    const payload = await request.json();
    const { fromListId, toListId, itemId, sku_code, item_name, price, amount, lots } = payload;

    if (!fromListId || !toListId || !itemId || !sku_code) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }
    if (fromListId === toListId) {
      return NextResponse.json({ error: '출발 지점과 도착 지점은 같을 수 없습니다.' }, { status: 400 });
    }

    // 2. 수량 검증: Number 변환 후 1 이상 정수만 허용
    if (amount === undefined || amount === null || typeof amount === 'boolean') {
      return NextResponse.json({ error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
    }
    const parsedAmount = typeof amount === 'string' && amount.trim() === '' ? NaN : Number(amount);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 1) {
      return NextResponse.json({ error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 });
    }
    const validAmount = parsedAmount;
    const capCheck = await checkInboundCapacity(adminDb, company_code, toListId, [{ itemId: sku_code, qty: validAmount }]);
    const capRes = capacityResponse(capCheck); if (capRes) return capRes;

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const lotPlan = lotPlanFromBody(lots, payload);
    const mismatchCtx = { db: adminDb, cc: company_code, listId: fromListId, itemId };

    await withLotMismatchMark(async () => {
      await adminDb.runTransaction(async (transaction) => {
        const buffer = createStockTxBuffer();

        // 1. 출발 창고 재고 검증
        const sourceItemRef = companyRef.collection('Lists').doc(fromListId).collection('Items').doc(itemId);
        const sourceDoc = await transaction.get(sourceItemRef);
        if (!sourceDoc.exists) {
          throw new Error('출발 창고에 해당 상품이 존재하지 않습니다.');
        }

        const sourceData = sourceDoc.data();
        assertLotsAllowed(sourceData, lots);
        const lotCtx = await readLotOutCtx(transaction, adminDb, company_code, fromListId, itemId, sourceData);
      if (Number(sourceData?.qc_hold_qty || 0) > 0) {
        assertAvailable(sourceData, validAmount, sourceData?.item_name || itemId);
      }
      const currentQty = Number(sourceData?.quantity || 0);
      if (currentQty < validAmount) {
        throw new Error(`재고가 부족합니다. (현재 재고: ${currentQty})`);
      }

      // Transfer_Logs doc ref 먼저 생성하여 transfer_log_id 확보
      const logRef = companyRef.collection('Transfer_Logs').doc();
      const transfer_log_id = logRef.id;

      // 2. 도착 창고에서 동일 SKU 조회 (트랜잭션 내부에서 수행)
      const destItemsRef = companyRef.collection('Lists').doc(toListId).collection('Items');
      const destQuery = destItemsRef.where('sku_code', '==', sku_code).limit(1);
      const destSnap = await transaction.get(destQuery);
      const inTxRef = companyRef.collection('Inventory_Transactions').doc();

      if (!destSnap.empty) {
        // 기존 품목 증가
        const destItemDoc = destSnap.docs[0];
        const destItemRef = destItemDoc.ref;
        const destData = destItemDoc.data();
        const destQty = Number(destData?.quantity || 0);
        const destItemId = destItemDoc.id;

        applyStockChangeInTx(transaction, buffer, {
          itemRef: destItemRef,
          item: destData,
          prevQty: destQty,
          nextQty: destQty + validAmount,
          fallbackName: item_name || destData?.item_name || '',
          inbound: { qty: validAmount, unitCost: null },
          itemExtra: { updated_at: FieldValue.serverTimestamp() },
          itRef: inTxRef,
          itDoc: {
            company_code, item_id: destItemId, item_name: item_name || destData?.item_name || '',
            list_id: toListId, type: 'IN', sub_type: '지점이동', quantity: validAmount,
            previous_quantity: destQty, new_quantity: destQty + validAmount, memo: 'BRANCH_TRANSFER_IN',
            transfer_log_id, counterpart_list_id: fromListId, created_at: FieldValue.serverTimestamp(),
            created_by: uid, branch_uid: docBranchUid({ actor: authResult.userData, source: destData }),
          },
          noAlarm: true,
        });
      } else {
        // 도착 창고에 없으면 신규 생성
        const newItemRef = destItemsRef.doc();
        const destItemId = newItemRef.id;

        applyStockChangeInTx(transaction, buffer, {
          itemRef: newItemRef,
          prevQty: 0,
          nextQty: validAmount,
          mode: 'create',
          fallbackName: item_name || '',
          itemExtra: {
            item_name: item_name || '', sku_code, price: Number(price) || 0,
            image_url: sourceData?.image_url || '', lot_tracked: sourceData?.lot_tracked === true, is_food: sourceData?.is_food === true, created_at: FieldValue.serverTimestamp(),
            updated_at: FieldValue.serverTimestamp(), created_by: uid, is_deleted: false,
          },
          itRef: inTxRef,
          itDoc: {
            company_code, item_id: destItemId, item_name: item_name || '',
            list_id: toListId, type: 'IN', sub_type: '지점이동', quantity: validAmount,
            previous_quantity: 0, new_quantity: validAmount, memo: 'BRANCH_TRANSFER_IN',
            transfer_log_id, counterpart_list_id: fromListId, created_at: FieldValue.serverTimestamp(),
            created_by: uid, branch_uid: docBranchUid({ actor: authResult.userData, source: null }),
          },
          noAlarm: true,
        });
      }

      // 3. 출발 창고 재고 차감 (항상 OUT 이력 1건 + 알람 txPatch)
      const outTxRef = companyRef.collection('Inventory_Transactions').doc();
      applyStockChangeInTx(transaction, buffer, {
        itemRef: sourceItemRef,
        item: sourceData,
        prevQty: currentQty,
        nextQty: currentQty - validAmount,
        fallbackName: item_name || sourceData?.item_name || '',
        itemExtra: { updated_at: FieldValue.serverTimestamp() },
        itRef: outTxRef,
        itDoc: {
          company_code, item_id: itemId, item_name: item_name || sourceData?.item_name || '',
          list_id: fromListId, type: 'OUT', sub_type: '지점이동', quantity: validAmount,
          previous_quantity: currentQty, new_quantity: currentQty - validAmount, memo: 'BRANCH_TRANSFER_OUT',
          transfer_log_id, counterpart_list_id: toListId, created_at: FieldValue.serverTimestamp(),
          created_by: uid, branch_uid: docBranchUid({ actor: authResult.userData, source: sourceData }),
        },
        noAlarm: false,
        lotPurpose: 'TRANSFER_OUT',
        lotPlan,
        lotCtx,
        actor: { uid, role: authResult.userData.role || 'staff' },
      });

      // 4. Transfer_Logs 기록
      transaction.set(logRef, {
        from_list_id: fromListId, to_list_id: toListId, barcode: sku_code, product_name: item_name || '',
        amount: validAmount, status: 'COMPLETED', created_at: FieldValue.serverTimestamp(),
        created_by: uid, created_by_name: userName,
      });
    });
    }, mismatchCtx);

    const warningPayload = capCheck?.over ? { capacity_warning: { capacity: capCheck.capacity, used: capCheck.used, incomingPallets: capCheck.incomingPallets } } : {};
    return NextResponse.json({ success: true, message: '재고 이동이 완료되었습니다.', ...warningPayload });
  } catch (error: any) {
    if (error instanceof QcHoldInsufficientError) {
      return NextResponse.json({ error: error.publicMessage, code: 'QC_HOLD_INSUFFICIENT' }, { status: 409 });
    }
    if (error.message?.includes('재고가 부족합니다') || error.message?.includes('존재하지 않습니다')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return apiError(error);
  }
}
