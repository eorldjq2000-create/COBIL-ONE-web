import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { enableLotSettings } from '@/services/inventory/lotSettings';

export const dynamic = 'force-dynamic';

const SettingsPatchSchema = z.object({
  list_id: z.string().min(1),
  item_id: z.string().min(1),
  lot_tracked: z.boolean().optional(),
  is_food: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;
    if (!cc) {
      return NextResponse.json({ error: 'COMPANY_CODE_REQUIRED' }, { status: 400 });
    }

    const db = getAdminDb();
    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    const canWrite = isMasterOrAdmin || await checkWritePermission(uid, cc, 'canManageWarehouse', db);
    if (!canWrite) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const parsed = SettingsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_REQUEST', detail: parsed.error.issues }, { status: 400 });
    }

    const actor = {
      uid,
      company_code: cc,
      role: userData.role || '',
      name: userData.name || '',
      userName: userData.user_name || userData.name || '',
      rank: userData.rank || userData.position_name || '',
      branch_code: userData.branch_code || 'HQ',
    };

    const result = await enableLotSettings(db, actor, parsed.data);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    if (err?.status && err.status < 500) {
      const code = err?.code || 'ERROR';
      return NextResponse.json({ error: code, code }, { status: err.status });
    }
    return apiError(err);
  }
}
