import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { authorizePriceList } from '@/app/api/sales/price-list/_auth';
import { apiError } from '@/lib/apiErrorResponse';
import { SalesContractError } from '@/services/sales/salesContractLoad';
import { ClientPriceError } from '@/lib/sales/clientPrice';

export interface ContractAuth {
  uid: string;
  company_code: string;
  userData: Record<string, unknown>;
}

const CODE_STATUS: Record<string, number> = {
  INVALID_INPUT: 400,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  CLIENT_REQUIRED: 400,
  INVALID_PERIOD: 400,
  START_IN_PAST: 400,
  PERIOD_TOO_LONG: 400,
  CONTRACT_FORBIDDEN: 403,
  QUOTATION_NOT_FOUND: 404,
  CLIENT_NOT_FOUND: 404,
  ALREADY_CONTRACTED: 409,
  QUOTATION_REJECTED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  PREVIEW_STALE: 409,
  LINES_BLOCKED: 409,
  PRICE_REV_CONFLICT: 409,
  CONTRACT_LOCKED: 409,
  PRICE_PERIOD_OVERLAP: 409,
  PERIOD_ALREADY_STARTED: 409,
  PRICE_PERIODS_LIMIT: 409,
  CONTRACT_NOT_FOUND: 404,
  NOT_ACTIVE: 409,
  TERMINATE_IN_PAST: 400,
  TERMINATE_AFTER_END: 400,
  INVALID_SIGNED_DATE: 400,
  INVALID_TERMINATE_REASON: 400,
};

export async function authorizeContract(
  req: NextRequest,
  mode: 'V' | 'W'
): Promise<ContractAuth | NextResponse> {
  const authRes = await authorizePriceList(req, mode);
  if (authRes instanceof NextResponse) {
    if (authRes.status === 403) {
      return NextResponse.json({ error: 'CONTRACT_FORBIDDEN', code: 'CONTRACT_FORBIDDEN' }, { status: 403 });
    }
    return authRes;
  }

  const db = getAdminDb();
  const userDoc = await db.collection('Users').doc(authRes.uid).get();
  const userData = {
    uid: authRes.uid,
    company_code: authRes.company_code,
    ...(userDoc.exists ? (userDoc.data() as Record<string, unknown>) : {}),
  };

  return { uid: authRes.uid, company_code: authRes.company_code, userData };
}

export function contractError(error: unknown): NextResponse {
  if (error instanceof SalesContractError) {
    const status = error.status ?? CODE_STATUS[error.code] ?? 400;
    const body: Record<string, unknown> = {
      error: error.message,
      code: error.code,
      ...(error.extra || {}),
    };
    return NextResponse.json(body, { status });
  }
  if (error instanceof ClientPriceError) {
    const status = CODE_STATUS[error.code] ?? 400;
    return NextResponse.json({ error: error.message, code: error.code }, { status });
  }
  return apiError(error);
}
