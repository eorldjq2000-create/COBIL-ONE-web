import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';
import { FieldValue } from 'firebase-admin/firestore';
import { planSeatUpdate } from '@/lib/seats/moduleSeats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await verifyAdmin(request);
  if (auth.error) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let isSuper = (auth as any).superAdmin === true || (auth.userData as any)?.superAdmin === true;
  if (!isSuper && auth.uid) {
    try {
      const adminDoc = await adminDb.collection('Admins').doc(auth.uid).get();
      isSuper = adminDoc?.data?.()?.superAdmin === true;
    } catch {
      isSuper = false;
    }
  }
  if (!isSuper) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Only superAdmin can modify subscriptions.' },
      { status: 403 }
    );
  }

  // Rate Limit Check (limit: 50 per 3600s)
  const rateLimit = await checkRateLimit(`admin_update_sub_${auth.uid}`, 50, 3600);
  if (!rateLimit.success) {
    return NextResponse.json({
      error: 'RATE_LIMIT_EXCEEDED: Too many requests. Update subscription limit exceeded.',
      limit: rateLimit.limit, remaining: rateLimit.remaining, reset: rateLimit.reset,
    }, { status: 429 });
  }

  try {
    const body = await request.json();
    const {
      targetType, // 'company' or 'user'
      targetId,   // company.id or user.id
      activeModules,
      billingCycle,
      maxUsers,
      serviceCredits,
      subscription_end_date, // Date string or null
      subscriptionStatus,
      moduleSeats, // 선택: { [moduleId]: { extra } } — 회사별 추가 좌석
    } = body;

    if (!targetType || !targetId) {
      return NextResponse.json({ error: 'Missing targetType or targetId' }, { status: 400 });
    }

    let end_date_field: Date | null = null;
    if (subscription_end_date !== null && subscription_end_date !== undefined && subscription_end_date !== '') {
      const parsedDate = typeof subscription_end_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(subscription_end_date)
        ? new Date(`${subscription_end_date}T23:59:59.999+09:00`)
        : new Date(subscription_end_date);

      if (isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: 'Invalid subscription_end_date' }, { status: 400 });
      }
      end_date_field = parsedDate;
    }

    const batch = adminDb.batch();
    const userLimitNumber = maxUsers ? Number(maxUsers) : 5;

    // 모듈 데이터를 Firestore에 맞게 포맷팅
    const formattedModules: Record<string, any> = {};
    if (activeModules && typeof activeModules === 'object') {
      Object.keys(activeModules).forEach(key => {
        if (activeModules[key]) {
          formattedModules[key] = {
            status: subscriptionStatus === 'ACTIVE' ? 'ACTIVE' : 
                    subscriptionStatus === 'TRIAL' ? 'TRIAL' : 'EXPIRED',
            updatedAt: new Date().toISOString(),
          };
        }
      });
    }

    const commonUpdates: any = {
      planType: 'CUSTOM_MODULES', // 레거시 호환
      activeModules: formattedModules,
      billingCycle: 'MONTHLY',
      subscription_end_date: end_date_field,
      subscriptionStatus: subscriptionStatus,
      auto_renew: subscriptionStatus === 'ACTIVE' || subscriptionStatus === 'TRIAL',
      maxUsers: userLimitNumber,
      maxStaff: userLimitNumber,
      staffLimit: userLimitNumber,
      updated_at: FieldValue.serverTimestamp()
    };

    if (serviceCredits !== undefined) {
      commonUpdates.serviceCredits = Number(serviceCredits);
    }

    if (targetType === 'company') {
      const companyRef = adminDb.collection('Companies').doc(targetId);
      const companyDoc = await companyRef.get();

      if (!companyDoc.exists) {
        return NextResponse.json({ error: 'Company not found' }, { status: 404 });
      }

      const seat = await planSeatUpdate(adminDb, targetId, moduleSeats, activeModules);
      if ('fail' in seat) return NextResponse.json(seat.fail.body, { status: seat.fail.status });
      batch.update(companyRef, { ...commonUpdates, ...seat.updates });

      // Update all users in this company
      const usersSnapshot = await adminDb.collection('Users').where('company_code', '==', targetId).get();
      usersSnapshot.forEach(doc => {
        batch.update(doc.ref, { ...commonUpdates });
      });
    } else if (targetType === 'user') {
      const userRef = adminDb.collection('Users').doc(targetId);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      const userData = userDoc.data();
      const seat = await planSeatUpdate(adminDb, userData?.company_code, moduleSeats, activeModules);
      if ('fail' in seat) return NextResponse.json(seat.fail.body, { status: seat.fail.status });
      batch.update(userRef, { ...commonUpdates });

      // If the user has a company, update the company too
      if (userData?.company_code) {
        const companyRef = adminDb.collection('Companies').doc(userData.company_code);
        batch.update(companyRef, {
          planType: commonUpdates.planType,
          activeModules: commonUpdates.activeModules,
          billingCycle: commonUpdates.billingCycle,
          subscription_end_date: commonUpdates.subscription_end_date,
          subscriptionStatus: commonUpdates.subscriptionStatus,
          maxStaff: commonUpdates.maxStaff,
          updated_at: FieldValue.serverTimestamp(),
          ...seat.updates,
        });
        // Also update all other users in that company to keep them in sync
        const otherUsersSnapshot = await adminDb.collection('Users')
          .where('company_code', '==', userData.company_code)
          .get();
        
        otherUsersSnapshot.forEach(doc => {
          if (doc.id !== targetId) {
             batch.update(doc.ref, { ...commonUpdates });
          }
        });
      }
    } else {
       return NextResponse.json({ error: 'Invalid targetType' }, { status: 400 });
    }

    await batch.commit();

    return NextResponse.json({ success: true, message: 'Subscription updated successfully' });
  } catch (error: any) {
    console.error('Update subscription error:', error);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
