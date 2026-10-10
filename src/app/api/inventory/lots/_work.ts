import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';

export interface LotWorkActor {
  uid: string;
  role: string;
  name: string;
  rank: string;
  branch_code: string;
  company_code: string;
  userData: any;
}

export async function authorizeLotWork(
  req: NextRequest,
  mode: 'W' | 'M'
): Promise<{ db: any; cc: string; actor: LotWorkActor } | NextResponse> {
  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData) {
    return NextResponse.json({ error: 'UNAUTHORIZED', code: 'UNAUTHORIZED' }, { status: 401 });
  }

  const { uid, userData } = auth;
  const cc = userData.company_code;
  if (!cc) {
    return NextResponse.json({ error: 'COMPANY_CODE_REQUIRED', code: 'COMPANY_CODE_REQUIRED' }, { status: 400 });
  }

  if (userData.role === 'viewer') {
    return NextResponse.json({ error: 'FORBIDDEN', code: 'FORBIDDEN' }, { status: 403 });
  }

  const db = getAdminDb();
  const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';

  if (mode === 'M') {
    if (!isMasterOrAdmin) {
      return NextResponse.json({ error: 'FORBIDDEN', code: 'FORBIDDEN' }, { status: 403 });
    }
  } else if (mode === 'W') {
    const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canManageWarehouse', db));
    if (!canWrite) {
      return NextResponse.json({ error: 'FORBIDDEN', code: 'FORBIDDEN' }, { status: 403 });
    }
  }

  const actor: LotWorkActor = {
    uid,
    company_code: cc,
    role: userData.role || '',
    name: userData.name || '',
    rank: userData.rank || userData.position_name || '',
    branch_code: userData.branch_code || 'HQ',
    userData,
  };

  return { db, cc, actor };
}

export async function readJsonBody(req: NextRequest, maxBytes = 8192): Promise<unknown> {
  const cl = req.headers?.get ? req.headers.get('content-length') : null;
  if (cl && parseInt(cl, 10) > maxBytes) {
    throw new LotGuardError('PAYLOAD_TOO_LARGE', 413);
  }

  let text: string;
  try {
    text = await req.text();
  } catch {
    throw new LotGuardError('INVALID_JSON', 400);
  }

  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new LotGuardError('PAYLOAD_TOO_LARGE', 413);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new LotGuardError('INVALID_JSON', 400);
  }
}

export function lotWorkError(err: unknown): NextResponse {
  return apiError(err);
}
