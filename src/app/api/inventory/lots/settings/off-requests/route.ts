import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { createLotOffRequest } from '@/services/inventory/lotOffRequests';

export const dynamic = 'force-dynamic';

const OffRequestSchema = z.object({
  list_id: z.string().min(1),
  item_id: z.string().min(1),
  change: z.enum(['LOT_OFF', 'FOOD_OFF']),
});

export async function POST(req: NextRequest) {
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

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const parsed = OffRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_REQUEST', detail: parsed.error.issues }, { status: 400 });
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

    const result = await createLotOffRequest(db, actor, parsed.data);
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
