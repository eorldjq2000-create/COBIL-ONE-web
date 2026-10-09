import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkParcelRequestLimit } from '@/lib/logistics/parcelRateLimit';
import { canManageParcelContract } from '@/lib/logistics/parcel/canManageParcelContract';
import { ALLOWED_CARRIER_CODES, type AllowedCarrierCode } from '@/lib/logistics/parcel/contractInput';
import { checkContractApproval } from '@/services/logistics/carrierContractCheck';

export async function POST(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const resolvedParams = await params;
  const rawCode = (resolvedParams?.code || '').toUpperCase();
  if (!ALLOWED_CARRIER_CODES.includes(rawCode as AllowedCarrierCode)) {
    return NextResponse.json({ error: 'CARRIER_NOT_FOUND' }, { status: 404 });
  }
  const code = rawCode as AllowedCarrierCode;

  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData?.company_code) {
    return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
  }

  if (!canManageParcelContract(auth.userData)) {
    return NextResponse.json({ error: 'CONTRACT_FORBIDDEN' }, { status: 403 });
  }

  const cc = auth.userData.company_code;
  const rateLimit = await checkParcelRequestLimit('contract_verify', { cc, uid: auth.uid });
  if (!rateLimit.ok) {
    return NextResponse.json(
      { error: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  const adminDb = getAdminDb();
  const res = await checkContractApproval(adminDb, { uid: auth.uid, company_code: cc }, code);
  return NextResponse.json(res.body, { status: res.status });
}
