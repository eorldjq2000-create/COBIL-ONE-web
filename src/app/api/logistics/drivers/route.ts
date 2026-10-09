import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { createDriver, maskDriverPhone } from '@/services/logistics/fleet';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const body = await req.json().catch(() => ({}));
    const result = await createDriver(db, authResult.userData.company_code, body, {
      uid: authResult.uid,
      userData: authResult.userData,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) }, { status: s });
    }
    return apiError(caught, '기사 등록 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult;
    const cc = userData.company_code;

    const canView = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
    if (!canView) {
      return NextResponse.json({ error: '창고 조회 권한(canViewWarehouse)이 없습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('include_inactive') === '1';

    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(userData, switchOn);
    const snap = await db.collection('Companies').doc(cc).collection('Drivers').get();
    const allDocs = snap.docs ? snap.docs.map((d: any) => (typeof d.data === 'function' ? d.data() : d.data)) : [];
    const scoped = filterByScope(allDocs, scope);

    const filtered = includeInactive ? scoped : scoped.filter((d: any) => d.is_active !== false);
    const hasInactive = scoped.some((d: any) => d.is_active === false);

    const drivers = filtered.map((d: any) => ({
      ...d,
      phone: maskDriverPhone(d.phone || ''),
    }));

    return NextResponse.json({ drivers, hasInactive });
  } catch (caught: any) {
    return apiError(caught, '기사 목록 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
