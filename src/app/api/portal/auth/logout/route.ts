import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAdminDb } from '@/lib/firebase-admin';
import { requirePortalSession } from '@/lib/portal/requirePortalUser';
import { revokeDevice, TrustedDevice } from '@/lib/portal/deviceTrust';
import { writePortalAccessLog } from '@/lib/portal/portalAccessLog';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const cookieVal = req.cookies.get('portal_dc')?.value;
  const authRes = await requirePortalSession(req, { allowPendingEmail: true });

  if (authRes.ok && cookieVal) {
    const user = authRes.user;
    const adminDb = getAdminDb();
    const deviceHash = crypto.createHash('sha256').update(cookieVal).digest('hex');
    const devicesRef = adminDb
      .collection('PortalUsers')
      .doc(user.uid)
      .collection('Private')
      .doc('devices');

    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(devicesRef);
      if (!snap.exists) return;
      const data = snap.data();
      const rawDevices = (Array.isArray(data?.devices) ? data.devices : []) as TrustedDevice[];
      const exists = rawDevices.some((d) => d.h === deviceHash);
      if (!exists) return;
      const updated = revokeDevice(rawDevices, deviceHash);
      tx.update(devicesRef, { devices: updated });
    });

    await writePortalAccessLog(
      adminDb,
      user.company_code,
      {
        portal_uid: user.uid,
        client_id: user.client_id,
        action: 'LOGOUT',
      },
      req
    );
  }

  const res = NextResponse.json(
    { ok: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  res.headers.set(
    'Set-Cookie',
    'portal_dc=; Max-Age=0; Path=/api/portal/auth; HttpOnly; Secure; SameSite=Strict'
  );
  return res;
}
