import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { google } from 'googleapis';

export async function POST(request: NextRequest) {
  try {
    // 1. Enforce Admin Authorization
    const adminSession = await verifyAdmin(request);

    // 2. Request Body Parsing
    const { purchaseToken, productId, userId, userEmail, amount, planId } = await request.json();

    if (!purchaseToken || !productId || !userId || !userEmail) {
      return createErrorResponse('INVALID_REQUEST: Missing required payment verification info.', 400);
    }

    // 3. Fail-Closed: Verify Google Play API Credentials Presence
    const clientEmail = process.env.GOOGLE_PLAY_CLIENT_EMAIL;
    const privateKeyRaw = process.env.GOOGLE_PLAY_PRIVATE_KEY;

    if (!clientEmail || !privateKeyRaw) {
      console.error('[PAYMENT_VERIFY_503] Google Play credentials missing in environment.');
      return createErrorResponse('SERVICE_UNAVAILABLE: Google Play API verification service not configured.', 503);
    }

    let isVerified = false;
    let paymentStatus = 'failed';

    // 4. Server-to-Server Google Play Android Publisher API Verification
    try {
      const authClient = new google.auth.JWT({
        email: clientEmail,
        key: privateKeyRaw.replace(/\\n/g, '\n'),
        scopes: ['https://www.googleapis.com/auth/androidpublisher'],
      });

      const androidPublisher = google.androidpublisher({
        version: 'v3',
        auth: authClient,
      });

      const packageName = process.env.ANDROID_PACKAGE_NAME || 'kr.cobil.cobilone';

      const res = await androidPublisher.purchases.subscriptions.get({
        packageName: packageName,
        subscriptionId: productId,
        token: purchaseToken,
      });

      // paymentState: 1 (Payment received)
      if (res.data && res.data.paymentState === 1) {
        isVerified = true;
        paymentStatus = 'success';
      } else {
        isVerified = false;
        paymentStatus = 'failed';
        console.error('[PAYMENT_VERIFY_FAILED] Google Play unverified response:', res.data);
      }
    } catch (googleError: any) {
      console.error('[PAYMENT_VERIFY_ERROR] Google Play verification failed:', googleError);
      return createErrorResponse(`PAYMENT_VERIFICATION_FAILED: ${googleError?.message || 'Google Play API error'}`, 502);
    }

    if (!isVerified) {
      return createErrorResponse('PAYMENT_REJECTED: Google Play receipt verification failed.', 400);
    }

    // 5. Store Verified Payment Record & Update User Subscription Status Atomically
    // purchaseToken (or hash) as doc ID to prevent double verification / reuse replay attack
    const paymentDocRef = adminDb.collection('payments').doc(purchaseToken);
    const existingPayment = await paymentDocRef.get();

    if (existingPayment.exists && existingPayment.data()?.status === 'success') {
      return NextResponse.json({
        success: true,
        message: 'Payment receipt already processed.',
        verifiedBy: adminSession.email,
        timestamp: new Date().toISOString(),
      });
    }

    const batch = adminDb.batch();

    batch.set(paymentDocRef, {
      payment_id: purchaseToken,
      user_id: userId,
      user_email: userEmail,
      purchase_token: purchaseToken,
      product_id: productId,
      plan_id: planId || productId,
      amount: amount || 0,
      status: paymentStatus,
      verified_by: adminSession.email,
      created_at: new Date(),
    });

    batch.update(adminDb.collection('Users').doc(userId), {
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      updated_at: new Date(),
    });

    await batch.commit();

    return NextResponse.json({
      success: true,
      message: 'Payment receipt verified and subscription status activated.',
      verifiedBy: adminSession.email,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    const message = error.message || 'INTERNAL_SERVER_ERROR';
    const status = message.includes('AUTH') ? 401 : 500;
    return createErrorResponse(message, status);
  }
}
