import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authService } from '@/services/auth.service';
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  try {
    let uid = '';
    let companyCode = '';

    // 1) Session Cookie Auth
    const sessionCookie = request.cookies.get('session')?.value;
    if (sessionCookie) {
      try {
        const decodedClaims = await authService.verifySessionCookie(sessionCookie);
        uid = decodedClaims.uid;
        companyCode = decodedClaims.companyCode || decodedClaims.company_code;
      } catch (e) {}
    }

    // 2) Fallback to Bearer Token
    if (!uid || !companyCode) {
      const authHeader = request.headers.get('Authorization');
      if (authHeader?.startsWith('Bearer ')) {
        const token = authHeader.split('Bearer ')[1];
        const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '';
        try {
          const decodedToken = await verifyFirebaseIdToken(token, projectId);
          uid = decodedToken.uid;
          const adminDb = getAdminDb();
          const userDoc = await adminDb.collection('Users').doc(uid).get();
          if (userDoc.exists) {
            companyCode = userDoc.data()?.company_code || userDoc.data()?.companyCode;
          }
        } catch (e) {}
      }
    }

    if (!uid || !companyCode) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { paymentId, tokenAmount, amount } = await request.json();

    if (!paymentId || !tokenAmount || !amount) {
      return NextResponse.json({ error: 'Missing required parameters' }, { status: 400 });
    }

    const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
    await pendingRef.set({
      type: 'ai_token_purchase',
      paymentId,
      tokenAmount: Number(tokenAmount),
      amount: Number(amount),
      uid,
      company_code: companyCode,
      status: 'PENDING',
      createdAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, paymentId });
  } catch (error: any) {
    console.error('Prepare Token Purchase Error:', error);
    return NextResponse.json({ error: 'Failed to prepare token purchase' }, { status: 500 });
  }
}
