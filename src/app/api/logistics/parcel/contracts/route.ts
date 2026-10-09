import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkParcelRequestLimit } from '@/lib/logistics/parcelRateLimit';
import {
  canManageParcelContract,
  canViewParcelContracts,
} from '@/lib/logistics/parcel/canManageParcelContract';
import { listContracts, saveContract } from '@/services/logistics/carrierContracts';

export async function POST(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData?.company_code) {
    return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
  }

  if (!canManageParcelContract(auth.userData)) {
    return NextResponse.json({ error: 'CONTRACT_FORBIDDEN' }, { status: 403 });
  }

  const cc = auth.userData.company_code;
  const rateLimit = await checkParcelRequestLimit('contract_save', { cc, uid: auth.uid });
  if (!rateLimit.ok) {
    return NextResponse.json(
      { error: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSec) } }
    );
  }

  const idemHeader = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const adminDb = getAdminDb();
  const res = await saveContract(adminDb, { uid: auth.uid, company_code: cc }, body, idemHeader);
  return NextResponse.json(res.body, { status: res.status });
}

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.uid || !auth.userData?.company_code) {
    return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
  }

  const adminDb = getAdminDb();
  const allowed = await canViewParcelContracts(
    { uid: auth.uid, company_code: auth.userData.company_code, userData: auth.userData },
    adminDb
  );
  if (!allowed) {
    return NextResponse.json({ error: 'CONTRACT_FORBIDDEN' }, { status: 403 });
  }

  const contracts = await listContracts(adminDb, { uid: auth.uid, company_code: auth.userData.company_code });
  return NextResponse.json({ success: true, contracts });
}
