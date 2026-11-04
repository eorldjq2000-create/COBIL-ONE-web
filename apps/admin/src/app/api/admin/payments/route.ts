import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';

// 카드번호·빌링키 등 민감 필드가 응답에 섞이지 않도록 화면이 쓰는 필드만 허용
const PAYMENT_PUBLIC_FIELDS = [
  'payment_id', 'amount', 'status', 'company_code', 'uid', 'user_id',
  'created_at', 'updated_at', 'method', 'purchased_modules', 'provider',
  'plan_type', 'billing_cycle', 'purchase_token',
] as const;

export async function GET(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10), 1), 100);
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1);
    const offset = (page - 1) * limit;

    // 1. Total count query
    const totalSnap = await adminDb.collection('payments').count().get();
    const total = totalSnap.data().count;
    const totalPages = Math.ceil(total / limit);

    // 2. Paginated data query
    let query: FirebaseFirestore.Query = adminDb
      .collection('payments')
      .orderBy('created_at', 'desc')
      .offset(offset)
      .limit(limit);

    const paymentsSnapshot = await query.get();

    const payments: any[] = [];
    paymentsSnapshot.forEach(doc => {
      const data = doc.data();
      const safe: Record<string, any> = { id: doc.id };
      for (const key of PAYMENT_PUBLIC_FIELDS) {
        if (data[key] !== undefined) safe[key] = data[key];
      }
      payments.push(safe);
    });

    return NextResponse.json({
      payments,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasMore: page < totalPages,
      },
    });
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
      status: status,
      updated_at: new Date(),
    });

    // 2. If refunded/cancelled, update user subscription status
    if (status === 'refunded' || status === 'cancelled') {
      await adminDb.collection('Users').doc(user_id).update({
        subscriptionStatus: 'EXPIRED',
        updated_at: new Date(),
      });
    }

    return NextResponse.json({ success: true, message: 'Payment updated successfully' });
  } catch (error: any) {
    console.error('Error updating payment:', error);
    return NextResponse.json({ error: 'Failed to update payment' }, { status: 500 });
  }
}
