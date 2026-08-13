import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }
    const uid = decodedToken.uid;
    
    const userDoc = await getAdminDb().collection("Users").doc(uid).get();
    if (!userDoc.exists) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const company_code = userDoc.data()?.company_code;
    if (!company_code) return NextResponse.json({ error: "No company associated" }, { status: 400 });

    const { paymentId, amount, reason, modId } = await request.json();

    if (!paymentId || !amount) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      return NextResponse.json({ error: 'PortOne Secret not configured' }, { status: 500 });
    }

    // 1. 포트원 결제 취소 API 호출
    const response = await fetch(`https://api.portone.io/payments/${paymentId}/cancel`, {
      method: 'POST',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amount,
        reason: reason || '구독 중도 해지 (사용일수 및 위약금 차감)',
        requester: 'customer'
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('PortOne Cancel Failed:', data);
      return NextResponse.json({ error: 'Payment cancel failed', details: data }, { status: response.status });
    }

    // 2. Firestore 상태 업데이트 (해지된 모듈 권한 회수)
    const companyRef = getAdminDb().collection('Companies').doc(company_code);
    const userRef = getAdminDb().collection('Users').doc(uid);
    
    // 이 모듈을 완전히 EXPIRED로 처리
    const updateData = {
      [`activeModules.${modId}.status`]: 'EXPIRED',
      [`activeModules.${modId}.cancelledAt`]: new Date(),
      [`activeModules.${modId}.refundAmount`]: amount
    };

    await companyRef.update(updateData);
    await userRef.update(updateData);

    return NextResponse.json({ success: true, message: 'Successfully cancelled and refunded', data }, { status: 200 });

  } catch (error: any) {
    console.error('Cancel Processing Exception:', error);
    return NextResponse.json({ error: 'Internal Server Error', message: error.message }, { status: 500 });
  }
}
