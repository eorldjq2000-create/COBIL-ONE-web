import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/api-auth';
import { checkRateLimit } from '@/lib/rateLimit';
import { FieldValue } from 'firebase-admin/firestore';
import { logAuditEvent } from '@/lib/auth/verifyAdmin';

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
      { error: 'FORBIDDEN: Only superAdmin can modify service credits.' },
      { status: 403 }
    );
  }

  // Rate Limit Check (limit: 50 per 3600s)
  const rateLimit = await checkRateLimit(`admin_credit_${auth.uid}`, 50, 3600);
  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: 'RATE_LIMIT_EXCEEDED: Too many requests. Credit grant limit exceeded.',
        limit: rateLimit.limit,
        remaining: rateLimit.remaining,
        reset: rateLimit.reset,
      },
      { status: 429 }
    );
  }

  try {
    const { companyId, creditAmount, reason } = await request.json();

    if (
      !companyId ||
      typeof creditAmount !== 'number' ||
      !Number.isInteger(creditAmount) ||
      creditAmount === 0 ||
      Math.abs(creditAmount) > 1000000
    ) {
      return NextResponse.json(
        { error: 'INVALID_REQUEST: companyId가 필요하며, creditAmount는 0이 아니고 절대값 100만 이하인 정수여야 합니다.' },
        { status: 400 }
      );
    }

    const companyRef = adminDb.collection('Companies').doc(companyId);
    const doc = await companyRef.get();

    if (!doc.exists) {
      return NextResponse.json({ error: '해당 기업을 찾을 수 없습니다.' }, { status: 404 });
    }

    const companyData = doc.data();
    const previousCredits = Number(companyData?.serviceCredits || 0);
    const newCredits = previousCredits + creditAmount;
    const creditReason = reason || '관리자 수동 SLA 보상 지급';

    // SLA 서비스 크레딧 수동 증감
    await companyRef.update({
      serviceCredits: FieldValue.increment(creditAmount),
      last_credit_reason: creditReason,
      updated_at: FieldValue.serverTimestamp(),
    });

    // 대표 계정 동기화
    const usersSnapshot = await adminDb
      .collection('Users')
      .where('company_code', '==', companyId)
      .where('role', '==', 'master')
      .get();

    usersSnapshot.forEach(async (userDoc) => {
      await userDoc.ref.update({
        serviceCredits: FieldValue.increment(creditAmount),
        updated_at: FieldValue.serverTimestamp(),
      });
    });

    // 감사로그 기록: 조정 전 값·증감·조정 후 값·대상·사유 기록
    await logAuditEvent(
      'CREDIT_ADJUSTED',
      { uid: auth.uid, email: auth.userData?.email || '' },
      {
        targetId: companyId,
        companyId,
        previousCredits,
        creditAmount,
        newCredits,
        reason: creditReason,
        adjustedAt: new Date().toISOString(),
      }
    );

    return NextResponse.json({ success: true, message: `SLA 크레딧 ${creditAmount}원이 변경되었습니다.` });
  } catch (error: any) {
    console.error('Credit grant error:', error);
    return NextResponse.json({ error: '크레딧 변경 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
