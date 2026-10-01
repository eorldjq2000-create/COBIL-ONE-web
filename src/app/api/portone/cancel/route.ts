import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.userData) {
      return NextResponse.json(
        { error: auth.error || 'Unauthorized' },
        { status: auth.status || 401 }
      );
    }

    if (auth.userData.role !== 'master') {
      return NextResponse.json({ error: 'MASTER_ONLY' }, { status: 403 });
    }

    const uid = auth.uid;
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const reason = typeof body?.reason === 'string' ? body.reason : '';

    const adminDb = getAdminDb();
    const companyRef = adminDb.collection('Companies').doc(company_code);
    const companySnap = await companyRef.get();
    if (!companySnap.exists) {
      return NextResponse.json({ error: 'COMPANY_NOT_FOUND' }, { status: 404 });
    }

    const companyData = companySnap.data() || {};
    if (companyData.auto_renew !== true) {
      return NextResponse.json({ ok: true, alreadyCancelled: true }, { status: 200 });
    }

    const billingKey = companyData.billingKey;
    if (billingKey) {
      const portoneSecret = process.env.PORTONE_API_SECRET;
      if (!portoneSecret) {
        return NextResponse.json({ error: 'PortOne Secret not configured' }, { status: 500 });
      }

      let response: Response;
      try {
        response = await fetchWithTimeout(
          'https://api.portone.io/payment-schedules',
          {
            method: 'DELETE',
            headers: {
              'Authorization': `PortOne ${portoneSecret}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ billingKey }),
          },
          10000
        );
      } catch (fetchErr) {
        console.error('PortOne Cancel Schedule Fetch Exception:', fetchErr);
        return NextResponse.json({ error: 'PAYMENT_CANCEL_FAILED' }, { status: 502 });
      }

      if (!response.ok) {
        console.error('PortOne Cancel Schedule Failed:', response.status);
        return NextResponse.json({ error: 'PAYMENT_CANCEL_FAILED' }, { status: 502 });
      }
    }

    const userRef = adminDb.collection('Users').doc(uid);
    const updateData = {
      auto_renew: false,
      cancel_requested_at: FieldValue.serverTimestamp(),
      cancel_reason: reason.slice(0, 200),
      next_payment_id: FieldValue.delete(),
    };

    await companyRef.update(updateData);
    await userRef.update(updateData);

    return NextResponse.json(
      { ok: true, message: 'Subscription auto-renew cancelled successfully' },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
