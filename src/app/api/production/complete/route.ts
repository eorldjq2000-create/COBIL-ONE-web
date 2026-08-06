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
    const verifiedUid = authResult.uid;
    const verifiedUserData = authResult.userData;
    const userCompanyCode = verifiedUserData.company_code;

    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey) {
      return NextResponse.json({ error: "Idempotency-Key header is required for this transaction" }, { status: 400 });
    }

    const body = await request.json();
    const { orderId, company_code } = body;
    const targetCompanyCode = company_code || userCompanyCode;
    const verifiedUserName = verifiedUserData.user_name || verifiedUserData.name || '작업자';

    if (!orderId || !targetCompanyCode) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 생산 오더 처리 권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    
    // 1. 오더 정보 조회
    const companyRef = db.collection('Companies').doc(targetCompanyCode);
    const idempotencyRef = companyRef.collection('IdempotentKeys').doc(idempotencyKey);
    const orderRef = companyRef.collection('ProductionOrders').doc(orderId);
    const orderSnap = await orderRef.get();
    
    if (!orderSnap.exists) {
      return NextResponse.json({ error: '해당 생산지시를 찾을 수 없습니다.' }, { status: 404 });
    }

    const orderData = orderSnap.data();
    if (!orderData) throw new Error('Data not found');
    
    if (orderData.status === 'COMPLETED') {
      return NextResponse.json({ error: '이미 생산이 완료된 지시입니다.' }, { status: 400 });
    }

    const whId = orderData.warehouse_id;
    if (!whId) {
      return NextResponse.json({ error: '창고가 지정되지 않은 생산지시입니다.' }, { status: 400 });
    }

    // 트랜잭션 실행
    try {
      await db.runTransaction(async (transaction) => {
        const keyDoc = await transaction.get(idempotencyRef);
        if (keyDoc.exists) {
          throw new Error("ALREADY_PROCESSED");
        }

        // 2. 창고 인벤토리(기존 ERP 구조: Lists/{whId}/Items) 로드
        const invQuery = companyRef.collection('Lists').doc(whId).collection('Items');
        const invSnap = await transaction.get(invQuery);
        
        const inventoryDocs: any[] = invSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const requiredMats = orderData.required_materials || [];

      
      const materialRefs: any[] = [];
      let errorMessage = null;

      // 3. 자재 검증
      for (const rm of requiredMats) {
        const invItem = inventoryDocs.find(inv => inv.item_name === rm.name);
        if (!invItem) {
          errorMessage = `[${rm.name}] 자재가 ${orderData.warehouse_name} 창고에 존재하지 않습니다.`;
          break;
        }
        if ((invItem.quantity || 0) < rm.required_qty) {
          errorMessage = `[${rm.name}] 자재가 부족합니다. (현재: ${invItem.quantity || 0}, 필요: ${rm.required_qty})`;
          break;
        }
        materialRefs.push({ 
          ref: db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc(invItem.id), 
          decreaseQty: rm.required_qty, 
          invItem 
        });
      }

      if (errorMessage) {
        throw new Error(errorMessage);
      }

      // 4. 제품 인벤토리 확인
      let productInvItem = inventoryDocs.find(inv => inv.item_name === orderData.product_name);
      const dateStr = new Date().toISOString().split('T')[0];

      // 5. 쓰기 작업 예약
      for (const mat of materialRefs) {
        // 자재 차감
        transaction.update(mat.ref, { 
          quantity: (mat.invItem.quantity || 0) - mat.decreaseQty,
          updated_at: FieldValue.serverTimestamp() 
        });
        
        // 자재 출고 기록 (기존 ERP 구조: Inventory_Transactions)
        const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: targetCompanyCode,
          type: 'OUT',
          sub_type: '생산출고',
          item_id: mat.invItem.id,
          item_name: mat.invItem.item_name,
          warehouse_id: whId,
          warehouse_name: orderData.warehouse_name,
          quantity: mat.decreaseQty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          note: `[${orderData.product_name}] 생산 출고`
        });
      }

      // 완성품 입고
      if (productInvItem) {
        const pRef = db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc(productInvItem.id);
        transaction.update(pRef, {
          quantity: (productInvItem.quantity || 0) + orderData.planned_qty,
          updated_at: FieldValue.serverTimestamp()
        });
        
        const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: targetCompanyCode,
          type: 'IN',
          sub_type: '생산입고',
          item_id: productInvItem.id,
          item_name: productInvItem.item_name,
          warehouse_id: whId,
          warehouse_name: orderData.warehouse_name,
          quantity: orderData.planned_qty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          note: `생산 완료 입고`
        });
      } else {
        // 제품 새로 생성
        const newInvRef = db.collection('Companies').doc(targetCompanyCode).collection('Lists').doc(whId).collection('Items').doc();
        transaction.set(newInvRef, {
          company_code: targetCompanyCode,
          item_name: orderData.product_name,
          warehouse_id: whId,
          warehouse_name: orderData.warehouse_name,
          quantity: orderData.planned_qty,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          updated_at: FieldValue.serverTimestamp(),
        });
        
        const txRef = db.collection('Companies').doc(targetCompanyCode).collection('Inventory_Transactions').doc();
        transaction.set(txRef, {
          company_code: targetCompanyCode,
          type: 'IN',
          sub_type: '생산입고',
          item_id: newInvRef.id,
          item_name: orderData.product_name,
          warehouse_id: whId,
          warehouse_name: orderData.warehouse_name,
          quantity: orderData.planned_qty,
          date: dateStr,
          created_at: FieldValue.serverTimestamp(),
          created_by: verifiedUid,
          note: `생산 완료 입고 (신규 생성)`
        });
      }

      // 오더 상태 변경
        transaction.update(orderRef, {
          status: 'COMPLETED',
          updated_at: FieldValue.serverTimestamp()
        });

        transaction.set(idempotencyRef, {
          processedAt: new Date().toISOString(),
          path: "/api/production/complete",
          method: "POST"
        });
      });
    } catch (err: any) {
      if (err.message === "ALREADY_PROCESSED") {
        return NextResponse.json({ success: true, message: 'Already processed' }, { status: 200 });
      }
      throw err;
    }

    return NextResponse.json({ success: true, message: '생산 처리가 성공적으로 완료되었습니다.' }, { status: 200 });

  } catch (error: any) {
    console.error('API Error [Production Complete]:', error);
    return NextResponse.json({ error: error.message || '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
