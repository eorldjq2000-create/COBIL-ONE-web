import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export interface LotReadCtx {
  db: any;
  cc: string;
  uid: string;
  userData: any;
  scope: 'ALL' | string[];
  canViewSales: boolean;
  nowMs: number;
}

export type LotReadAuthResult = { ctx: LotReadCtx } | { res: NextResponse };

export async function authorizeLotRead(
  req: NextRequest,
  dbOverride?: any
): Promise<LotReadAuthResult> {
  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData) {
    return {
      res: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 }),
    };
  }

  const { uid, userData } = auth;
  const cc = typeof userData.company_code === 'string' ? userData.company_code.trim() : '';
  if (!cc) {
    return {
      res: NextResponse.json({ error: 'COMPANY_CODE_REQUIRED' }, { status: 400 }),
    };
  }

  const db = dbOverride || getAdminDb();
  const canViewWarehouse = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
  if (!canViewWarehouse) {
    return {
      res: NextResponse.json({ error: 'PERMISSION_DENIED' }, { status: 403 }),
    };
  }

  const canViewSales = Boolean(
    await checkViewPermission(uid, cc, 'canViewSales', db, userData)
  );
  const switchOn = await readBranchSwitch(db, cc);
  const scope = branchScope(userData, switchOn);
  const nowMs = Date.now();

  return {
    ctx: {
      db,
      cc,
      uid,
      userData,
      scope,
      canViewSales,
      nowMs,
    },
  };
}
