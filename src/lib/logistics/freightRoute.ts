import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { apiError } from '@/lib/apiErrorResponse';

export type FreightRoutePermission = 'V' | 'W' | 'M';

export interface FreightRouteContext {
  cc: string;
  uid: string;
  userData: Record<string, any>;
  req: NextRequest;
}

export type FreightRouteWork = (
  c: FreightRouteContext
) => Promise<{ body: unknown; status?: number } | { raw: NextResponse }>;

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function runFreightRoute(
  req: NextRequest,
  perm: FreightRoutePermission,
  work: FreightRouteWork,
  failMessage: string
): Promise<NextResponse> {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      const status = authResult.status || 401;
      return withNoStore(
        NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status })
      );
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code;

    if (perm === 'V') {
      const allowed = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
      if (!allowed) {
        return withNoStore(
          NextResponse.json(
            { error: '창고 조회 권한(canViewWarehouse)이 없습니다.' },
            { status: 403 }
          )
        );
      }
    } else if (perm === 'W') {
      const permError = await requireWarehouseWrite(authResult, db);
      if (permError) {
        return withNoStore(permError);
      }
    } else if (perm === 'M') {
      const role = userData?.role;
      if (role !== 'master' && role !== 'admin') {
        return withNoStore(
          NextResponse.json(
            { error: '대표·관리자만 할 수 있습니다.' },
            { status: 403 }
          )
        );
      }
    }

    const workRes = await work({ cc, uid, userData, req });
    if ('raw' in workRes) {
      return withNoStore(workRes.raw);
    }

    const status = workRes.status ?? 200;
    return withNoStore(NextResponse.json(workRes.body, { status }));
  } catch (caught: any) {
    const s = caught?.status ?? caught?.statusCode;
    if (typeof s === 'number' && Number.isInteger(s) && s >= 400 && s < 500) {
      const payload: Record<string, any> = { error: caught.message };
      if (caught.code !== undefined) {
        payload.code = caught.code;
      }
      if (caught.details !== undefined) {
        payload.details = caught.details;
      }
      return withNoStore(NextResponse.json(payload, { status: s }));
    }
    const errRes = apiError(caught, failMessage, 500);
    return withNoStore(errRes);
  }
}
