import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';

export async function GET(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  try {
    const paymentsSnapshot = await adminDb.collection('payments').get();
    const payments: any[] = [];
    paymentsSnapshot.forEach(doc => {
      payments.push({ id: doc.id, ...doc.data() });
    });

    payments.sort((a, b) => {
      const aTime = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
      const bTime = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
      return bTime - aTime;
    });

    return NextResponse.json({ payments });
  } catch (error: any) {
    console.error('Error fetching payments:', error);
    return NextResponse.json({ error: 'Failed to fetch payments' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  try {
    const { payment_id, status, user_id } = await request.json();

    if (!payment_id || !status || !user_id) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // 1. Update payment status
    await adminDb.collection('payments').doc(payment_id).update({
      status: status
    });

    // 2. If refunded/cancelled, update user subscription status
    if (status === 'refunded' || status === 'cancelled') {
      await adminDb.collection('Users').doc(user_id).update({
        subscription_status: 'expired'
      });
    }

    return NextResponse.json({ success: true, message: 'Payment updated successfully' });
  } catch (error: any) {
    console.error('Error updating payment:', error);
    return NextResponse.json({ error: 'Failed to update payment' }, { status: 500 });
  }
}
