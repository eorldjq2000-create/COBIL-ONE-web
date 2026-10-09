import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { PriceListServiceError } from '@/services/sales/priceList';
import { ClientPriceError } from '@/lib/sales/clientPrice';

export interface PriceListAuth { uid: string; company_code: string }

const CODE_STATUS: Record<string, number> = {
  INVALID_INPUT: 400, INVALID_PRICE: 400, INVALID_PERIOD: 400, PRICE_NOT_FOUND: 404, ITEM_NOT_FOUND: 404,
  CLIENT_NOT_FOUND: 404, PRICE_PERIOD_OVERLAP: 409, PRICE_REV_CONFLICT: 409, PERIOD_ALREADY_STARTED: 409,
  PRICE_PERIODS_LIMIT: 409, CONTRACT_LOCKED: 409,
};

/** V = master/admin 또는 canViewSales, W = master/admin 또는 (canWriteSales ∧ canApproveOrders). 회사 코드는 토큰에서만. */
export async function authorizePriceList(req: NextRequest, mode: 'V' | 'W'): Promise<PriceListAuth | NextResponse> {
  const auth = await verifyUser(req);
  if (auth.status !== 200 || !auth.uid || !auth.userData) {
    return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
  }
  const company_code = auth.userData.company_code as string | undefined;
  if (!company_code) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const role = auth.userData.role as string | undefined;
  if (role !== 'master' && role !== 'admin') {
    const db = getAdminDb();
    const ok = mode === 'V'
      ? await checkViewPermission(auth.uid, company_code, 'canViewSales', db, auth.userData)
      : (await checkWritePermission(auth.uid, company_code, 'canWriteSales', db))
        && (await checkWritePermission(auth.uid, company_code, 'canApproveOrders', db));
    if (!ok) return NextResponse.json({ error: 'PRICE_LIST_FORBIDDEN', code: 'PRICE_LIST_FORBIDDEN' }, { status: 403 });
  }
  return { uid: auth.uid, company_code };
}

export function priceListError(error: unknown): NextResponse {
  if (error instanceof PriceListServiceError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error instanceof ClientPriceError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: CODE_STATUS[error.code] || 400 });
  }
  return apiError(error);
}
