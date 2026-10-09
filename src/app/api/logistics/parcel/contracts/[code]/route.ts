import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { canManageParcelContract } from '@/lib/logistics/parcel/canManageParcelContract';
import { ALLOWED_CARRIER_CODES, type AllowedCarrierCode } from '@/lib/logistics/parcel/contractInput';
import { updateContract } from '@/services/logistics/carrierContracts';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
  }

  const adminDb = getAdminDb();
  const res = await updateContract(adminDb, { uid: auth.uid, company_code: auth.userData.company_code }, code, body);
  return NextResponse.json(res.body, { status: res.status });
}
