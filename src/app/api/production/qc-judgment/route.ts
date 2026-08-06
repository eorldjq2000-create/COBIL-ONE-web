import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUserData = authResult.userData;
    const userCompanyCode = verifiedUserData.company_code;

    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Idempotency-Key header is required" }, { status: 400 });
    }

    const body = await request.json();
    const { orderId, result, notes, targetWarehouseId, sampleSize = 10, passCount = 10, failCount = 0 } = body;

    if (!orderId || !result) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    const db = getAdminDb();
    const companyRef = db.collection('Companies').doc(userCompanyCode);
    const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
    const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

    await db.runTransaction(async (transaction) => {
      // 1. 멱등성 체크
      const keySnap = await transaction.get(idempotencyRef);
      if (keySnap.exists) {
        throw new Error('DUPLICATE_TRANSACTION: 이미 처리된 QC 판정 요청입니다.');
      }

      // 2. 생산 오더 확인
      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('해당 생산지시를 찾을 수 없습니다.');
      }
      const orderData = orderSnap.data();

      // 3. QC 레코드 기록
      const qcRecordRef = orderRef.collection('QCRecords').doc();
      const timestamp = new Date().toISOString();
      const verifiedUserName = verifiedUserData.user_name || verifiedUserData.name || '품질검사원';

      transaction.set(qcRecordRef, {
        result,
        notes: notes || '',
        sampleSize,
        passCount,
        failCount,
        inspected_by: verifiedUserName,
        created_at: timestamp,
      });

      // 4. 오더 QC 상태 업데이트
      transaction.update(orderRef, {
        qc_status: result,
        last_qc_at: timestamp,
        last_qc_by: verifiedUserName,
      });

      // 5. 판정 결과별 재고 반영 / 격리이관 처리
      if (result === 'PASS') {
        const whId = targetWarehouseId || orderData?.warehouse_id;
        const productName = orderData?.product_name || orderData?.bom_name;
        if (whId && productName) {
          const itemsQuery = companyRef.collection('Lists').doc(whId).collection('Items');
          const invSnap = await transaction.get(itemsQuery);
          const existingItem = invSnap.docs.find(d => d.data().item_name === productName);
          
          if (existingItem) {
            transaction.update(existingItem.ref, {
              quantity: FieldValue.increment(Number(orderData.qty || 1)),
              updated_at: timestamp,
            });
          } else {
            const newItemRef = itemsQuery.doc();
            transaction.set(newItemRef, {
              item_name: productName,
              sku_code: `SKU-${orderData.bom_id || orderId}`,
              quantity: Number(orderData.qty || 1),
              unit: orderData.unit || 'EA',
              price: 0,
              created_at: timestamp,
            });
          }
        }
      } else if (result === 'FAIL') {
        // 불량 격리이관 기록 (Transfer_Logs 컬렉션 연동)
        const transferRef = companyRef.collection('Transfer_Logs').doc();
        transaction.set(transferRef, {
          from_list_id: orderData?.warehouse_id || '생산라인',
          to_list_id: '불량격리창고',
          product_name: orderData?.product_name || orderData?.bom_name || '생산품',
          amount: Number(orderData?.qty || 1),
          status: 'QC_REJECTED_QUARANTINE',
          reason: notes || '품질 검사 불합격 격리 이관',
          created_at: timestamp,
          created_by_name: verifiedUserName,
        });
      }

      // 멱등성 키 기록
      transaction.set(idempotencyRef, {
        processed_at: timestamp,
        action: 'QC_JUDGEMENT',
        orderId,
        result,
      });
    });

    return NextResponse.json({ success: true, message: `QC 판정(${result})이 정상 등록되었습니다.` });
  } catch (err: any) {
    if (err.message?.startsWith('DUPLICATE_TRANSACTION')) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
