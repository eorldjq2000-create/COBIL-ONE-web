import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { createLocationSchema } from '@/lib/inventory/locations/locationTypes';
import { LocationCodeError } from '@/lib/inventory/locations/locationCode';
import {
  createLocation,
  listLocations,
  LocationServiceError
} from '@/services/inventory/locationService';

function resolveErrorMessage(code: string, fallback: string): string {
  switch (code) {
    case 'WAREHOUSE_NOT_FOUND':
      return '지정된 창고가 존재하지 않거나 삭제되었습니다.';
    case 'CODE_TAKEN':
      return '이미 사용 중인 위치 코드입니다.';
    case 'BRANCH_FORBIDDEN':
      return '해당 지점의 창고에 접근할 권한이 없습니다.';
    case 'INVALID_CODE':
      return '유효하지 않은 위치 코드 형식입니다.';
    default:
      return fallback;
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: '인증이 필요합니다.', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;

    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get('warehouseId');
    if (!warehouseId || !warehouseId.trim()) {
      return NextResponse.json({ error: '창고 ID(warehouseId)가 필요합니다.', code: 'INVALID_REQUEST' }, { status: 400 });
    }

    const canView = await checkViewPermission(uid, cc, 'canViewWarehouse', adminDb, userData);
    if (!canView) {
      return NextResponse.json({ error: '창고 조회 권한이 없습니다.', code: 'PERMISSION_DENIED' }, { status: 403 });
    }

    const locations = await listLocations(adminDb, cc, userData, warehouseId.trim());
    return NextResponse.json({ success: true, data: locations });
  } catch (err: any) {
    if (err instanceof LocationServiceError || err instanceof LocationCodeError) {
      return NextResponse.json(
        { error: resolveErrorMessage(err.code, '조회에 실패했습니다.'), code: err.code },
        { status: err.status }
      );
    }
    return apiError(err, '보관위치 목록을 조회하는 중 오류가 발생했습니다.', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: '인증이 필요합니다.', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;

    const canWrite = userData.role === 'master' || userData.role === 'admin' ||
      await checkWritePermission(uid, cc, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: '창고 관리 권한이 없습니다.', code: 'PERMISSION_DENIED' }, { status: 403 });
    }

    const body = await req.json();
    const parseResult = createLocationSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json({ error: '입력값이 올바르지 않습니다.', code: 'INVALID_REQUEST' }, { status: 400 });
    }

    const created = await createLocation(adminDb, cc, userData, parseResult.data);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err: any) {
    if (err instanceof LocationServiceError || err instanceof LocationCodeError) {
      return NextResponse.json(
        { error: resolveErrorMessage(err.code, '위치 생성에 실패했습니다.'), code: err.code },
        { status: err.status }
      );
    }
    return apiError(err, '보관위치를 생성하는 중 오류가 발생했습니다.', 500);
  }
}
