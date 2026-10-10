import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { requireWarehouseWrite } from '@/lib/dispatch/requireWarehouseWrite';
import { apiError } from '@/lib/apiErrorResponse';

export interface DispatchRouteContext {
  params: Promise<{ id: string }>;
}

export interface DispatchRouteWorkArgs {
  cc: string;
  id: string;
  uid: string;
  userData: Record<string, any>;
  req: NextRequest;
}

export type DispatchRouteWork = (
  c: DispatchRouteWorkArgs
) => Promise<{ body: unknown; status?: number }>;

const ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

function withNoStore(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function runDispatchRoute(
  req: NextRequest,
  context: DispatchRouteContext,
  work: DispatchRouteWork,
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

    const permError = await requireWarehouseWrite(authResult, db);
    if (permError) {
      return withNoStore(permError);
    }

    const { id } = await context.params;
    if (typeof id !== 'string' || !ID_REGEX.test(id)) {
      return withNoStore(
        NextResponse.json(
          { error: '배차표 ID 형식이 올바르지 않습니다.' },
          { status: 400 }
        )
      );
    }

    const cc = authResult.userData.company_code;
    const workRes = await work({
      cc,
      id,
      uid: authResult.uid,
      userData: authResult.userData,
      req,
    });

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
