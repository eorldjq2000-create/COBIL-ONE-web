import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';

import { getAdminDb } from '@/lib/firebase-admin';

/**
 * COBIL-ONE Digital Stamp Registration API Route
 * RBAC Security Control:
 * - Registering `corporate_seal_url` requires 'ADMIN' or 'CEO' role.
 * - Registering personal `stamp_url` updates the current user's profile.
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ success: false, error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const verifiedUid = authResult.uid;
    const verifiedRole = (authResult.userData.role || 'STAFF').toUpperCase();
    const company_code = authResult.userData.company_code;

    if (!company_code) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { target_type, stamp_url, stamp_verified, extracted_name } = body;

    if (!stamp_url) {
      return NextResponse.json(
        { success: false, error: '필수 파라미터(stamp_url)가 누락되었습니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();

    // RBAC Security Gate: Corporate seal registration MUST be Admin or CEO (Check DB role, not body)
    if (target_type === 'CORPORATE') {
      const isAdminOrCeo = verifiedRole === 'ADMIN' || verifiedRole === 'CEO' || verifiedRole === 'MASTER';
      if (!isAdminOrCeo) {
        return NextResponse.json(
          {
            success: false,
            error: '🚨 [보안 거부] 전사 법인 인감 등록 권한이 없습니다. (관리자 또는 대표이사 계정 필요)',
          },
          { status: 403 }
        );
      }

      if (!company_code) {
        return NextResponse.json(
          { success: false, error: '소속 회사 코드 정보가 없습니다.' },
          { status: 400 }
        );
      }

      await adminDb.collection('Companies').doc(company_code).update({
        corporate_seal_url: stamp_url,
        corporate_seal_updated_at: new Date().toISOString(),
        corporate_seal_updated_by: verifiedUid,
      });
    } else {
      // PERSONAL stamp target
      await adminDb.collection('Users').doc(verifiedUid).update({
        stamp_url,
        ...(stamp_verified !== undefined ? { stamp_verified } : {}),
        stamp_updated_at: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      success: true,
      message: target_type === 'CORPORATE'
        ? '🏢 전사 법인 인장 등록이 안전하게 완료되었습니다.'
        : '👤 개인 전자도장 등록이 안전하게 완료되었습니다.',
      data: {
        target_type,
        stamp_url,
        extracted_name,
        registered_at: new Date().toISOString(),
      },
    });
  } catch (err: any) {
    return apiError(err);
  }
}
