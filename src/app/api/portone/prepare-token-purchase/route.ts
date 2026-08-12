import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const uid = authResult.uid;
    const company_code = authResult.userData.company_code;

    if (!uid || !company_code) {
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
      company_code,
      status: 'PENDING',
      created_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, paymentId });
  } catch (error: any) {
    console.error('Prepare Token Purchase Error:', error);
    return NextResponse.json({ error: 'Failed to prepare token purchase' }, { status: 500 });
  }
}
