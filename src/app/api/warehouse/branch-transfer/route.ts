import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';
import { assertAvailable, QcHoldInsufficientError } from '@/lib/inventory/availableQty';
import { stockChangeFor } from '@/lib/inventory/stockChangeFor';
import { docBranchUid } from '@/lib/branch/docBranch';

// POST: 지점간 재고 이동 트랜잭션
export async function POST(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return NextResponse.json(
      { error: authResult.error || 'Unauthorized' },
      { status: authResult.status || 401 }
    );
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
    return NextResponse.json(
      { error: '사창/재고 관리 권한이 없습니다. (권한: canManageWarehouse)' },
      { status: 403 }
    );
  }

  try {
    const { fromListId, toListId, itemId, sku_code, item_name, price, amount } = await request.json();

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

    const companyRef = adminDb.collection('Companies').doc(company_code);

    await adminDb.runTransaction(async (transaction) => {
      // 1. 출발 창고 재고 검증
      const sourceItemRef = companyRef.collection('Lists').doc(fromListId).collection('Items').doc(itemId);
      const sourceDoc = await transaction.get(sourceItemRef);

      if (!sourceDoc.exists) {
        throw new Error('출발 창고에 해당 상품이 존재하지 않습니다.');
      }

      const sourceData = sourceDoc.data();
      if (Number(sourceData?.qc_hold_qty || 0) > 0) {
        assertAvailable(sourceData, validAmount, sourceData?.item_name || itemId);
      }
      const currentQty = Number(sourceData?.quantity || 0);
      if (currentQty < validAmount) {
        throw new Error(`재고가 부족합니다. (현재 재고: ${currentQty})`);
      }

      // 2. 도착 창고에서 동일 SKU 조회 (트랜잭션 내부에서 수행)
      const destItemsRef = companyRef.collection('Lists').doc(toListId).collection('Items');
      const destQuery = destItemsRef.where('sku_code', '==', sku_code).limit(1);
      const destSnap = await transaction.get(destQuery);

      if (!destSnap.empty) {
        // 기존 품목 증가
        const destItemDoc = destSnap.docs[0];
        const destItemRef = destItemDoc.ref;
        const destQty = Number(destItemDoc.data()?.quantity || 0);
        const dChg = stockChangeFor(destItemDoc.data(), destQty, destQty + validAmount, { qty: validAmount, unitCost: null }, item_name);
        transaction.update(destItemRef, {
          quantity: destQty + validAmount,
          ...dChg.itemPatch,
          updated_at: FieldValue.serverTimestamp()
        });
      } else {
        // 도착 창고에 없으면 신규 생성
        const newItemRef = destItemsRef.doc();
        transaction.set(newItemRef, {
          item_name: item_name || '',
          sku_code: sku_code,
          price: Number(price) || 0,
          quantity: validAmount,
          status: stockChangeFor(null, 0, validAmount, undefined, item_name).itemPatch.status,
          image_url: sourceDoc.data()!.image_url || '',
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
          created_by: uid,
          is_deleted: false
        });
      }

      // 3. 출발 창고 재고 차감
      const sChg = stockChangeFor(sourceData, currentQty, currentQty - validAmount, undefined, item_name);
      transaction.update(sourceItemRef, {
        quantity: currentQty - validAmount,
        ...sChg.itemPatch,
        updated_at: FieldValue.serverTimestamp()
      });
      if (sChg.txPatch.is_alarm) {
        transaction.set(companyRef.collection('Inventory_Transactions').doc(), {
          company_code, item_id: itemId, item_name: item_name || '', list_id: fromListId, type: 'OUT', quantity: validAmount,
          previous_quantity: currentQty, new_quantity: currentQty - validAmount, memo: 'BRANCH_TRANSFER_OUT',
          created_at: FieldValue.serverTimestamp(), created_by: uid, ...sChg.txPatch,
          branch_uid: docBranchUid({ actor: authResult.userData, source: sourceData })
        });
      }

      // 4. Transfer_Logs 기록
      const logRef = companyRef.collection('Transfer_Logs').doc();
      transaction.set(logRef, {
        from_list_id: fromListId,
        to_list_id: toListId,
        barcode: sku_code,
        product_name: item_name || '',
        amount: validAmount,
        status: 'COMPLETED',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        created_by_name: userName
      });
    });

    return NextResponse.json({ success: true, message: '재고 이동이 완료되었습니다.' });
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
