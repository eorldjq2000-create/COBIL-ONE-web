import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  resolveRefundModules,
  planModuleRevocation,
  isModuleRefundAlreadyProcessed,
  buildModuleRefundUpdates,
  cancelPortOneWithRecovery,
} from '@/lib/billing/refundModules';
import { handleRefundCouponRestore } from './restoreCoupon';

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can process refunds.', 403);
    const rateLimit = await checkRateLimit(`admin_refund_${adminSession.uid}`, 20, 3600);
    if (!rateLimit.success) {
      return NextResponse.json({
        error: 'RATE_LIMIT_EXCEEDED: Too many requests. Refund limit exceeded.',
        limit: rateLimit.limit, remaining: rateLimit.remaining, reset: rateLimit.reset,
      }, { status: 429 });
    }

    const { paymentId } = await req.json();
    if (!paymentId || typeof paymentId !== 'string') {
      return createErrorResponse('INVALID_REQUEST: paymentId (string) is required.', 400);
    }

    const querySnapshot = await adminDb.collection('payments').where('payment_id', '==', paymentId).limit(1).get();
    if (querySnapshot.empty) {
      return createErrorResponse('NOT_FOUND: Payment record not found.', 404);
    }

    const paymentDoc = querySnapshot.docs[0];
    const paymentDocId = paymentDoc.id;
    const paymentData = paymentDoc.data();
    const authoritativePaymentId = paymentData.payment_id || paymentId;
    const userId = paymentData.user_id || paymentData.userId || paymentData.uid;
    if (!userId) {
      return createErrorResponse('INVALID_DATA: user_id/userId/uid missing from payment record.', 400);
    }

    if (paymentData.pay_method === 'SERVICE_CREDITS' || paymentData.pay_method === 'service_credits' || paymentData.provider === 'credits') {
      return createErrorResponse('크레딧 결제는 크레딧 조정으로 처리해야 합니다.', 409);
    }

    // 4. Retrieve User, Company, and (if needed) PendingPayments documents BEFORE any writes
    const userDocRef = adminDb.collection('Users').doc(userId);
    const userDoc = await userDocRef.get();
    const userData = userDoc.exists ? userDoc.data() : null;
    const userSubStatus = userData?.subscriptionStatus;

    const companyCode = userData?.company_code || paymentData?.company_code;
    const companyDocRef = companyCode ? adminDb.collection('Companies').doc(companyCode) : null;
    const companyDoc = companyDocRef ? await companyDocRef.get() : null;
    const companyData = companyDoc?.exists ? companyDoc.data() : null;
    const isCompanyExpired = !companyDoc?.exists || companyData?.subscriptionStatus === 'EXPIRED';

    let pendingData: any = null;
    if (!Array.isArray(paymentData.purchased_modules) || paymentData.purchased_modules.length === 0) {
      const pendingDoc = await adminDb.collection('PendingPayments').doc(authoritativePaymentId).get();
      if (pendingDoc.exists) pendingData = pendingDoc.data();
    }

    let refundModules = resolveRefundModules(paymentData, pendingData);
    if (paymentData.charge_kind === 'MID_TERM') {
      refundModules = Array.isArray(paymentData.added_modules) 
        ? paymentData.added_modules.filter((m: string) => typeof m === 'string')
        : [];
    }
    const isPaymentRefunded = paymentData.status === 'refunded';
    const isUserExpired = userSubStatus === 'EXPIRED';
    const userHasMods = Boolean(userData?.activeModules && typeof userData.activeModules === 'object');

    // 5-a & 5-b. Idempotency & Normalization
    if (isPaymentRefunded) {
      if (!refundModules) {
        if (isUserExpired && isCompanyExpired) {
          return NextResponse.json({ success: true, message: 'Payment already refunded.', paymentId: authoritativePaymentId, userId, alreadyProcessed: true });
        }
        if (!isUserExpired) await userDocRef.update({ subscriptionStatus: 'EXPIRED', updated_at: FieldValue.serverTimestamp() });
        if (companyDocRef && companyDoc?.exists && !isCompanyExpired) {
          await companyDocRef.update({ subscriptionStatus: 'EXPIRED', updated_at: FieldValue.serverTimestamp() });
        }
        return NextResponse.json({ success: true, message: 'Partial refund normalized.', paymentId: authoritativePaymentId, userId, normalized: true });
      }

      const plan = planModuleRevocation(companyData?.activeModules, refundModules);
      if (isModuleRefundAlreadyProcessed(plan, companyData?.activeModules || {}, userData?.activeModules || {}, userHasMods, isUserExpired, isCompanyExpired)) {
        return NextResponse.json({ success: true, message: 'Payment already refunded.', paymentId: authoritativePaymentId, userId, alreadyProcessed: true });
      }

      const ts = FieldValue.serverTimestamp();
      if (companyDocRef && companyDoc?.exists) {
        await companyDocRef.update(buildModuleRefundUpdates(plan.revokedModules, authoritativePaymentId, ts, plan.expireSubscription));
      }
      if (userHasMods || plan.expireSubscription) {
        const uUpdates = userHasMods
          ? buildModuleRefundUpdates(plan.revokedModules, authoritativePaymentId, ts, plan.expireSubscription)
          : { subscriptionStatus: 'EXPIRED', updated_at: ts };
        await userDocRef.update(uUpdates);
      }
      return NextResponse.json({ success: true, message: 'Partial refund normalized.', paymentId: authoritativePaymentId, userId, normalized: true });
    }

    // 6. PortOne PG Cancellation with PG_REQUESTED Recovery
    let pgCancelledAt: string | null = null;
    let pgCancellationId: string | null = null;
    const isRetry = paymentData.refund_state === 'PG_REQUESTED';

    if (!isRetry) {
      await adminDb.collection('payments').doc(paymentDocId).update({
        refund_state: 'PG_REQUESTED',
        refund_requested_at: FieldValue.serverTimestamp(),
        refund_requested_by: adminSession.email,
      });
    }

    try {
      const pgRes = await cancelPortOneWithRecovery(authoritativePaymentId, isRetry);
      pgCancellationId = pgRes.cancellationId;
      pgCancelledAt = pgRes.cancelledAt;
    } catch (err: any) {
      return createErrorResponse(`PAYMENT_CANCEL_FAILED: ${err.message || 'PG cancel call failed'}`, 502);
    }

    // 7. Atomic batch update
    const batch = adminDb.batch();
    const ts = FieldValue.serverTimestamp();
    const paymentUpdates: Record<string, any> = {
      status: 'refunded',
      refund_state: 'COMPLETED',
      refunded_at: ts,
      refunded_by: adminSession.email,
      pg_cancelled_at: pgCancelledAt,
      pg_cancellation_id: pgCancellationId,
    };

    if (!refundModules) {
      batch.update(userDocRef, { subscriptionStatus: 'EXPIRED', updated_at: ts });
      if (companyDocRef && companyDoc?.exists) {
        batch.update(companyDocRef, { 
          subscriptionStatus: 'EXPIRED', updated_at: ts,
          'billing.auto_pay': false, 'billing.status': 'ENDED', 'billing.end_reason': 'REFUNDED',
          'billing.next_charge_on': FieldValue.delete(), 'billing.auto_renew': false,
        });
      }
    } else {
      const plan = planModuleRevocation(companyData?.activeModules, refundModules);
      paymentUpdates.refunded_modules = plan.revokedModules;
      if (companyDocRef && companyDoc?.exists) {
        const cUpdates = buildModuleRefundUpdates(plan.revokedModules, authoritativePaymentId, ts, plan.expireSubscription);
        Object.assign(cUpdates, {
          'billing.auto_pay': false, 'billing.status': 'ENDED', 'billing.end_reason': 'REFUNDED',
          'billing.next_charge_on': FieldValue.delete(), 'billing.auto_renew': false,
        });
        if (paymentData.charge_kind === 'MID_TERM' && paymentData.seat_changes && typeof paymentData.seat_changes === 'object') {
          for (const [mod, change] of Object.entries<any>(paymentData.seat_changes)) {
            if (change && typeof change.from === 'number') {
              cUpdates[`activeModules.${mod}.paid_seats`] = change.from;
            }
          }
        }
        batch.update(companyDocRef, cUpdates);
      }
      if (userHasMods || plan.expireSubscription) {
        const uUpdates = userHasMods
          ? buildModuleRefundUpdates(plan.revokedModules, authoritativePaymentId, ts, plan.expireSubscription)
          : { subscriptionStatus: 'EXPIRED', updated_at: ts };
        batch.update(userDocRef, uUpdates);
      }
    }

    batch.update(adminDb.collection('payments').doc(paymentDocId), paymentUpdates);
    await batch.commit();

    const couponRestore = await handleRefundCouponRestore(adminDb, {
      paymentData, pendingData, companyCode, authoritativePaymentId,
    });

    return NextResponse.json({
      success: true,
      message: 'Payment successfully refunded.',
      paymentId: authoritativePaymentId,
      userId,
      timestamp: new Date().toISOString(),
      ...(couponRestore.status ? { coupon_restore: couponRestore.status } : {}),
    });
  } catch (error: any) {
    const message = error.message || 'REFUND_FAILED';
    const status = message.includes('AUTH_FORBIDDEN') ? 403 : message.includes('AUTH') ? 401 : 400;
    return createErrorResponse(message, status);
  }
}
