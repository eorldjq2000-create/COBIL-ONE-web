import { NextRequest, NextResponse } from 'next/server';
import { verifyUser, AppUserData } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { documentProfileSchema } from '@/lib/company/companyProfile';

export function isCompanyProfileManager(userData?: AppUserData): boolean {
  if (!userData) return false;
  const role = (userData.role || '').toLowerCase();
  const rank = (userData.rank || '').trim();
  return (
    role === 'master' ||
    role === 'admin' ||
    role === 'ceo' ||
    rank === '대표' ||
    rank === '대표이사'
  );
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { success: false, error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json(
        { success: false, error: '소속 회사 코드 정보가 없습니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const docSnap = await adminDb.collection('Companies').doc(company_code).get();

    if (!docSnap.exists) {
      return NextResponse.json(
        { success: true, profile: null },
        { status: 200 }
      );
    }

    const data = docSnap.data() || {};
    const profile =
      data.document_profile ||
      (data.company_name ? { company_name: data.company_name } : null);

    return NextResponse.json({ success: true, profile });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { success: false, error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    if (!isCompanyProfileManager(authResult.userData)) {
      return NextResponse.json(
        {
          success: false,
          error: '회사 문서 정보 수정 권한이 없습니다. (관리자 또는 대표이사 권한 필요)',
        },
        { status: 403 }
      );
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json(
        { success: false, error: '소속 회사 코드 정보가 없습니다.' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const parsed = documentProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || '잘못된 입력값입니다.',
        },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      document_profile: parsed.data,
    };
    if (parsed.data.seal_data_url !== undefined) {
      updatePayload.corporate_seal_url = parsed.data.seal_data_url;
    }

    const adminDb = getAdminDb();
    await adminDb.collection('Companies').doc(company_code).update(updatePayload);

    return NextResponse.json({ success: true, profile: parsed.data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
