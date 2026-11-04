import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';

export async function GET(request: NextRequest) {
  const authResult = await verifyAdmin(request);
  if (authResult.error) {
    return NextResponse.json({ error: authResult.error }, { status: authResult.status });
  }

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // 1. Total users count
    const totalUsersSnap = await adminDb.collection('Users').count().get();
    const totalUsers = totalUsersSnap.data().count;

    // 2. Today registered users count
    const todayUsersSnap = await adminDb
      .collection('Users')
      .where('created_at', '>=', today)
      .count()
      .get();
    const todayUsers = todayUsersSnap.data().count;

    // 3. Today purchases & revenue
    const todayPaysSnap = await adminDb
      .collection('payments')
      .where('created_at', '>=', today)
      .where('status', '==', 'success')
      .get();

    let todayPurchases = 0;
    let todayRevenue = 0;

    todayPaysSnap.forEach(doc => {
      todayPurchases++;
      todayRevenue += doc.data().amount || 0;
    });

    // 4. Payments for chart (limit to recent payments within 365 days, up to 500 items max)
    const chartPaymentsSnap = await adminDb
      .collection('payments')
      .where('status', '==', 'success')
      .orderBy('created_at', 'desc')
      .limit(500)
      .get();

    const chartPayments: any[] = [];
    chartPaymentsSnap.forEach(doc => {
      const data = doc.data();
      chartPayments.push({
        amount: data.amount || 0,
        created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : null,
      });
    });

    return NextResponse.json({
      stats: {
        todayUsers,
        todayPurchases,
        todayRevenue,
        totalUsers,
      },
      chartPayments,
    });
  } catch (error: any) {
    console.error('Error fetching dashboard stats:', error);
    return NextResponse.json({ error: 'Failed to fetch dashboard stats' }, { status: 500 });
  }
}
