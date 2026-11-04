import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions/serverPermissions';
import { getCostSettings, saveCostSettings } from '@/services/costing/costSettingsService';

const SettingsSchema = z.object({
  labor_rate_per_hour: z.number().int().nonnegative(),
  overhead_accounts: z.array(z.string()).min(1),
  allocation_base: z.enum(['LABOR_HOURS', 'LABOR_COST', 'MACHINE_HOURS']),
  overhead_rate_per_hour: z.number().int().nonnegative().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const db = getAdminDb();
    const settings = await getCostSettings(db, auth.userData.company_code);
    return NextResponse.json({ success: true, settings });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();

    const isMasterOrAdmin = auth.userData.role === 'master' || auth.userData.role === 'admin';
    let canWrite = isMasterOrAdmin;
    if (!canWrite) {
      const [pProd, pFin] = await Promise.all([
        checkWritePermission(auth.uid, cc, 'canWriteProduction', db).catch(() => false),
        checkWritePermission(auth.uid, cc, 'canWriteFinance', db).catch(() => false),
      ]);
      canWrite = pProd || pFin;
    }

    if (!canWrite) {
      return NextResponse.json({ error: '원가 설정 수정 권한이 없습니다.' }, { status: 403 });
    }

    const body = await req.json();
    const parsed = SettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '유효하지 않은 설정 데이터입니다.' }, { status: 400 });
    }

    const updated = await saveCostSettings(db, cc, parsed.data, {
      uid: auth.uid,
      name: auth.userData.name || auth.userData.user_name,
      rank: auth.userData.rank,
      branchCode: auth.userData.branch_code || auth.userData.branch,
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (error: unknown) {
    return apiError(error);
  }
}
