import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { executeProductionComplete } from './executeProductionComplete';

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

    if (!orderId || !targetCompanyCode) {
      return NextResponse.json({ error: '필수 파라미터가 누락되었습니다.' }, { status: 400 });
    }

    if (userCompanyCode !== targetCompanyCode) {
      return NextResponse.json({ error: '🚨 [보안 거부] 타사 생산 오더 처리 권한이 없습니다.' }, { status: 403 });
    }

    const db = getAdminDb();
    
    // 1. 오더 정보 조회
    const companyRef = db.collection('Companies').doc(targetCompanyCode);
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
      await executeProductionComplete({
        db,
        targetCompanyCode,
        orderId,
        idempotencyKey,
        orderData,
        whId,
        verifiedUid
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
