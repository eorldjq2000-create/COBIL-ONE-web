import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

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

  try {
    const { fromListId, toListId, itemId, sku_code, item_name, price, amount } = await request.json();

    if (!fromListId || !toListId || !itemId || !sku_code || !amount || amount <= 0) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (fromListId === toListId) {
      return NextResponse.json({ error: '출발 지점과 도착 지점은 같을 수 없습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);

    await adminDb.runTransaction(async (transaction) => {
      // 1. 출발 창고 재고 검증
      const sourceItemRef = companyRef.collection('Lists').doc(fromListId).collection('Items').doc(itemId);
      const sourceDoc = await transaction.get(sourceItemRef);

      if (!sourceDoc.exists) {
        throw new Error('출발 창고에 해당 상품이 존재하지 않습니다.');
      }

      const currentQty = sourceDoc.data()!.quantity || 0;
      if (currentQty < amount) {
        throw new Error(`재고가 부족합니다. (현재 재고: ${currentQty})`);
      }

      // 2. 도착 창고에서 동일 SKU 조회
      const destItemsRef = companyRef.collection('Lists').doc(toListId).collection('Items');
      const destSnap = await destItemsRef.where('sku_code', '==', sku_code).get();

      if (!destSnap.empty) {
        // 기존 품목 증가
        const destItemRef = destSnap.docs[0].ref;
        const destItemDoc = await transaction.get(destItemRef);
        const destQty = destItemDoc.exists ? (destItemDoc.data()!.quantity || 0) : 0;
        transaction.update(destItemRef, {
          quantity: destQty + amount,
          updated_at: FieldValue.serverTimestamp()
        });
      } else {
        // 도착 창고에 없으면 신규 생성
        const newItemRef = companyRef.collection('Lists').doc(toListId).collection('Items').doc();
        transaction.set(newItemRef, {
          item_name: item_name || '',
          sku_code: sku_code,
          price: Number(price) || 0,
          quantity: amount,
          image_url: sourceDoc.data()!.image_url || '',
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
          created_by: uid,
          is_deleted: false
        });
      }

      // 3. 출발 창고 재고 차감
      transaction.update(sourceItemRef, {
        quantity: currentQty - amount,
        updated_at: FieldValue.serverTimestamp()
      });

      // 4. Transfer_Logs 기록
      const logRef = companyRef.collection('Transfer_Logs').doc();
      transaction.set(logRef, {
        from_list_id: fromListId,
        to_list_id: toListId,
        barcode: sku_code,
        product_name: item_name || '',
        amount,
        status: 'COMPLETED',
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        created_by_name: userName
      });
    });

    return NextResponse.json({ success: true, message: '재고 이동이 완료되었습니다.' });
  } catch (error: any) {
    console.error('[API /api/warehouse/branch-transfer POST Error]', error);
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
