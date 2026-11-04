import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { unschedulePortOnePaymentV2 } from '@/lib/portone';

export async function POST(req: Request) {
  try {
    // 1. Enforce Admin Session Verification (Fail-Closed)
    const adminSession = await verifyAdmin(req);

    // 2. Request Body Parsing
    const { uid, reason } = await req.json();

    if (!uid || typeof uid !== 'string') {
      return createErrorResponse('INVALID_REQUEST: uid must be a non-empty string.', 400);
    }

    const userRef = adminDb.collection('Users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return createErrorResponse('NOT_FOUND: User subscription record not found.', 404);
    }

    const userData = userDoc.data();

    // 3. Check Company document and billingKey
    let companyRef = null;
    let companyDoc = null;
    let billingKey: string | null = null;

    if (userData?.company_code) {
      companyRef = adminDb.collection('Companies').doc(userData.company_code);
      companyDoc = await companyRef.get();
      if (companyDoc.exists) {
        billingKey = companyDoc.data()?.billingKey || null;
      }
    }

    // 4. Idempotency Check: If already CANCELED, return 200 without calling PG
    const isUserCanceled = userData?.subscriptionStatus === 'CANCELED';
    const isCompanyCanceled = !companyDoc?.exists || companyDoc?.data()?.subscriptionStatus === 'CANCELED';

    if (isUserCanceled && isCompanyCanceled && !billingKey) {
      return NextResponse.json({
        success: true,
        message: 'Subscription is already cancelled.',
        targetUid: uid,
        alreadyProcessed: true,
        timestamp: new Date().toISOString(),
      }, { status: 200 });
    }

    // 5. If billingKey exists, unschedule via PortOne first (fail -> 502 + 0 writes)
    if (billingKey) {
      try {
        await unschedulePortOnePaymentV2(billingKey);
      } catch (pgErr: any) {
        console.error('Failed to unschedule PortOne payment:', pgErr);
        return createErrorResponse(`PORTONE_UNSCHEDULE_FAILED: ${pgErr.message || 'Failed to unschedule billing key'}`, 502);
      }
    }

    // 6. Update User document
    const now = new Date();
    await userRef.update({
      subscriptionStatus: 'CANCELED',
      cancelled_at: now,
      cancelled_by: adminSession.uid,
      cancellation_reason: reason || 'Admin manual cancellation',
      updated_at: now,
    });

    // 7. Update Company document if exists (billingKey set to null)
    if (companyRef && companyDoc?.exists) {
      await companyRef.update({
        subscriptionStatus: 'CANCELED',
        billingKey: null,
        auto_renew: false,
        updated_at: now,
      });
    }

    // 8. Audit Logging
    await logAuditEvent('SUBSCRIPTION_CANCELLED', adminSession, {
      targetUid: uid,
      companyCode: userData?.company_code || null,
      unscheduledBillingKey: !!billingKey,
      reason: reason || 'Admin manual cancellation',
      cancelledAt: now.toISOString(),
    });

    return NextResponse.json({
      success: true,
      message: 'Subscription cancelled successfully.',
      targetUid: uid,
      cancelledBy: adminSession.email,
      timestamp: now.toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'SUBSCRIPTION_CANCEL_FAILED';
    const status = message.includes('AUTH') ? 401 : message.includes('NOT_FOUND') ? 404 : 500;
    return createErrorResponse(message, status);
  }
}

