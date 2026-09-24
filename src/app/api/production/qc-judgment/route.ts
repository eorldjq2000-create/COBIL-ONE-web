import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';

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
    const canWrite = await checkWritePermission(authResult.uid, userCompanyCode, 'canWriteProduction', db);
    if (!canWrite) {
      return NextResponse.json({ error: '생산/MES 쓰기 권한이 없습니다. (권한: canWriteProduction)' }, { status: 403 });
    }

    const companyRef = db.collection('Companies').doc(userCompanyCode);
    const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
    const orderRef = companyRef.collection('ProductionOrders').doc(orderId);

    await db.runTransaction(async (transaction) => {
      // 1. 모든 읽기(Read) 작업 선행
      const keySnap = await transaction.get(idempotencyRef);
      if (keySnap.exists) {
        throw new Error('DUPLICATE_TRANSACTION: 이미 처리된 QC 판정 요청입니다.');
      }

      const orderSnap = await transaction.get(orderRef);
      if (!orderSnap.exists) {
        throw new Error('해당 생산지시를 찾을 수 없습니다.');
      }
      const orderData = orderSnap.data();

      // 이미 판정된 지시 재판정 방지 (409 반환)
      if (orderData?.qc_status) {
        throw new Error('ALREADY_JUDGED: 이미 품질 판정이 완료된 지시입니다.');
      }

      // 실제 수량 파싱 (없는 qty 대신 실제 필드 순차 참조)
      const actualQty = Number(orderData?.planned_qty ?? orderData?.target_qty ?? orderData?.quantity ?? 0);

      // PASS 판정 시 인벤토리 읽기를 쓰기 작업 전에 반드시 선행
      const whId = targetWarehouseId || orderData?.warehouse_id;
      const productName = orderData?.product_name || orderData?.bom_name;
      let existingItemDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      let itemsColRef: FirebaseFirestore.CollectionReference | null = null;

      if (result === 'PASS' && whId && productName) {
        itemsColRef = companyRef.collection('Lists').doc(whId).collection('Items');
        const invSnap = await transaction.get(itemsColRef);
        existingItemDoc = invSnap.docs.find(d => d.data().item_name === productName) || null;
      }

      // 2. 모든 쓰기(Write) 작업 실행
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

      transaction.update(orderRef, {
        qc_status: result,
        last_qc_at: timestamp,
        last_qc_by: verifiedUserName,
      });

      if (result === 'PASS' && whId && productName && itemsColRef) {
        if (existingItemDoc) {
          transaction.update(existingItemDoc.ref, {
            quantity: FieldValue.increment(actualQty),
            updated_at: timestamp,
          });
        } else {
          const newItemRef = itemsColRef.doc();
          transaction.set(newItemRef, {
            item_name: productName,
            sku_code: `SKU-${orderData?.bom_id || orderId}`,
            quantity: actualQty,
            unit: orderData?.unit || 'EA',
            price: 0,
            created_at: timestamp,
          });
        }
      } else if (result === 'FAIL') {
        const transferRef = companyRef.collection('Transfer_Logs').doc();
        transaction.set(transferRef, {
          from_list_id: orderData?.warehouse_id || '생산라인',
          to_list_id: '불량격리창고',
          product_name: productName || '생산품',
          amount: actualQty,
          status: 'QC_REJECTED_QUARANTINE',
          reason: notes || '품질 검사 불합격 격리 이관',
          created_at: timestamp,
          created_by_name: verifiedUserName,
        });
      }

      transaction.set(idempotencyRef, {
        processed_at: timestamp,
        action: 'QC_JUDGEMENT',
        orderId,
        result,
      });
    });

    return NextResponse.json({ success: true, message: `QC 판정(${result})이 정상 등록되었습니다.` });
  } catch (err: any) {
    if (err.message?.startsWith('DUPLICATE_TRANSACTION') || err.message?.startsWith('ALREADY_JUDGED')) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err.message?.startsWith('해당 생산지시를 찾을 수 없습니다')) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
