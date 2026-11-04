import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { kstEndOfDayAfter } from '@/lib/kst';

export async function POST(req: Request) {
  try {
    // 1. Enforce Admin Session Verification (Fail-Closed)
    const adminSession = await verifyAdmin(req);

    // 2. Request Body Parsing & Bounds Guard
    const { uid, daysToAdd } = await req.json();

    if (!uid || typeof uid !== 'string') {
      return createErrorResponse('INVALID_REQUEST: uid must be a non-empty string.', 400);
    }

    if (!Number.isInteger(daysToAdd) || daysToAdd <= 0 || daysToAdd > 365) {
      return createErrorResponse('INVALID_REQUEST: daysToAdd must be an integer between 1 and 365.', 400);
    }

    const userRef = adminDb.collection('Users').doc(uid);
    const userDoc = await userRef.get();

    if (!userDoc.exists) {
      return createErrorResponse('NOT_FOUND: User subscription record not found.', 404);
    }

    const userData = userDoc.data();
    
    // 3. Compute Extension Expiry Date
    const now = new Date();
    let baseDate = now;
    if (userData?.subscription_end_date) {
      const raw = userData.subscription_end_date;
      const sec = raw._seconds ?? raw.seconds;
      const existing = raw.toDate
        ? raw.toDate()
        : new Date(typeof sec === 'number' ? sec * 1000 : raw);
      // 이미 만료되었거나 유효하지 않은 날짜면 오늘을 기준(baseDate=now)으로 삼는다.
      if (!isNaN(existing.getTime()) && existing > now) baseDate = existing;
    }
    baseDate = kstEndOfDayAfter(baseDate, { days: daysToAdd });
    
    const currentExtendedDays = userData?.last_extended_days || 0;
    const accumulatedExtendedDays = currentExtendedDays + daysToAdd;

    // 4. Update Users collection
    await userRef.update({
      subscription_end_date: baseDate,
      subscriptionStatus: 'ACTIVE',
      last_extended_days: accumulatedExtendedDays,
      last_extended_by: adminSession.uid,
      updated_at: new Date()
    });

    // 5. Update Companies collection to keep in sync
    if (userData?.company_code) {
      const companyRef = adminDb.collection('Companies').doc(userData.company_code);
      const companyDoc = await companyRef.get();
      if (companyDoc.exists) {
        await companyRef.update({
          subscription_end_date: baseDate,
          subscriptionStatus: 'ACTIVE',
          updated_at: new Date()
        });
      }
    }

    // 6. Audit Logging
    await logAuditEvent('SUBSCRIPTION_EXTENDED', adminSession, {
      targetUid: uid,
      daysAdded: daysToAdd,
      newExpiryTime: baseDate.toISOString(),
    });

    return NextResponse.json({
      success: true,
      message: 'Subscription extended successfully.',
      targetUid: uid,
      newExpireDate: baseDate,
      extendedBy: adminSession.email
    });
  } catch (error: any) {
    const message = error.message || 'SUBSCRIPTION_EXTEND_FAILED';
    const status = message.includes('AUTH') ? 401 : message.includes('NOT_FOUND') ? 404 : 500;
    return createErrorResponse(message, status);
  }
}
