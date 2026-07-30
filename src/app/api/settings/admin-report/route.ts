import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증 실패' }, { status: authResult.status || 401 });
    }

    const userData = authResult.userData;
    const role = userData?.role;

    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json(
        { error: '[보안 거부] 최고 관리자(master/admin) 전용 심층 리포트입니다.', code: 'FORBIDDEN_STAFF_ACCESS' },
        { status: 403 }
      );
    }

    const companyCode = userData?.company_code || 'COBIL_CORP';
    const adminDb = getAdminDb();

    // 심층 경영 지표 데이터 집계
    const [companyDoc, staffSnap] = await Promise.all([
      adminDb.collection('Companies').doc(companyCode).get(),
      adminDb.collection('AppUsers').where('company_code', '==', companyCode).get()
    ]);

    const compData = companyDoc.data() || {};
    const totalStaffCount = staffSnap.size;
    const planType = compData.plan_type || 'PRO_BUSINESS';
    const maxStaffLimit = compData.max_staff_limit || 10;
    const remainingAiTokens = compData.ai_token_balance ?? 8500;

    return NextResponse.json({
      success: true,
      report: {
        companyCode,
        planType,
        totalStaffCount,
        maxStaffLimit,
        staffUsagePercentage: Math.round((totalStaffCount / maxStaffLimit) * 100),
        remainingAiTokens,
        totalAiMonthlyLimit: 10000,
        backupStatus: 'ACTIVE',
        lastBackupAt: new Date().toISOString(),
        complianceScore: 98.5
      }
    });
  } catch (error: any) {
    console.error('Admin report API error:', error);
    return NextResponse.json({ error: '서버 내부 오류' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || '인증 실패' }, { status: authResult.status || 401 });
    }

    const userData = authResult.userData;
    const role = userData?.role;

    if (role !== 'master' && role !== 'admin') {
      return NextResponse.json({ error: '[보안 거부] 최고 관리자만 크레딧을 변경할 수 있습니다.' }, { status: 403 });
    }

    const body = await request.json();
    const { creditAmount, companyCode } = body;

    let targetCompany = userData?.company_code || 'COBIL_CORP';
    if (role === 'master' && companyCode) {
      targetCompany = companyCode;
    } else if (companyCode && companyCode !== targetCompany) {
      return NextResponse.json({ error: '[보안 경고] 타 회사의 크레딧을 변경할 권한이 없습니다.', code: 'BOLA_DETECTED' }, { status: 403 });
    }

    const amount = Number(creditAmount);

    if (isNaN(amount) || amount < 0) {
      return NextResponse.json({ error: '유효한 크레딧 숫자를 입력해주세요.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    await adminDb.collection('Companies').doc(targetCompany).set({
      ai_token_balance: amount,
      serviceCredits: amount,
      updated_at: new Date().toISOString()
    }, { merge: true });

    return NextResponse.json({
      success: true,
      message: `키패드로 지정한 ${amount.toLocaleString()} 크레딧이 성공적으로 부여되었습니다.`,
      creditAmount: amount
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
