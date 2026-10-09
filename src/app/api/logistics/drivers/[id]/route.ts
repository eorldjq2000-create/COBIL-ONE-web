import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { updateDriver } from '@/services/logistics/fleet';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '기사 ID가 필요합니다.' }, { status: 400 });
    }

    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }
    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) return permError;

    const body = await req.json().catch(() => ({}));
    const result = await updateDriver(db, authResult.userData.company_code, id, body, {
      uid: authResult.uid,
      userData: authResult.userData,
    });
    return NextResponse.json(result);
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      return NextResponse.json({ error: caught?.message || '요청 처리 실패', ...(caught?.code ? { code: caught.code } : {}) }, { status: s });
    }
    return apiError(caught, '기사 수정 중 서버 오류가 발생했습니다.', 500);
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: '기사 ID가 필요합니다.' }, { status: 400 });
    }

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

    const dRef = db.collection('Companies').doc(cc).collection('Drivers').doc(id);
    const snap = await dRef.get();
    if (!snap.exists) {
      return NextResponse.json({ error: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }
    const data = typeof snap.data === 'function' ? snap.data() : snap.data;

    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(userData, switchOn, data, uid)) {
      return NextResponse.json({ error: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }

    // 단건 조회는 원문 전화번호 그대로 반환 (수정 화면용)
    return NextResponse.json(data);
  } catch (caught: any) {
    return apiError(caught, '기사 상세 조회 중 서버 오류가 발생했습니다.', 500);
  }
}
