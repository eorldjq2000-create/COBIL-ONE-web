import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { approveLotOffRequest } from '@/services/inventory/lotOffRequests';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const role = userData.role || '';
    if (!['master', 'admin'].includes(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: 'COMPANY_CODE_REQUIRED' }, { status: 400 });
    }

    const { id } = await Promise.resolve(context.params);
    if (!id || !id.trim()) {
      return NextResponse.json({ error: 'INVALID_REQUEST_ID' }, { status: 400 });
    }

    const db = getAdminDb();
    const actor = {
      uid,
      company_code: cc,
      role,
      name: userData.name || '',
      userName: userData.user_name || userData.name || '',
      rank: userData.rank || userData.position_name || '',
      branch_code: userData.branch_code || 'HQ',
    };

    const result = await approveLotOffRequest(db, actor, id.trim());
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    if (err?.status && err.status < 500) {
      const code = err?.code || 'ERROR';
      return NextResponse.json(
        { error: code, code, ...(err.reasons ? { reasons: err.reasons } : {}) },
        { status: err.status }
      );
    }
    return apiError(err);
  }
}
