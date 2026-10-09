import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import {
  validatePortalPassword,
  verifyPortalPassword,
  hashPortalPassword,
  StoredPortalCredential,
} from '@/lib/portal/password';
import {
  findValidDevice,
  recordDeviceFailure,
  rotatePasswordDevice,
  TrustedDevice,
} from '@/lib/portal/deviceTrust';
import { checkLoginBudget, LoginLockState } from '@/lib/portal/loginBudget';
import { writePortalAccessLog } from '@/lib/portal/portalAccessLog';

export interface PortalAuthUser {
  uid: string;
  company_code: string;
  client_id: string;
  session_version?: number;
}

export interface PasswordChangeInput {
  current_password: string;
  new_password: string;
}

export interface PasswordChangeResult {
  ok: boolean;
  status: number;
  code?: string;
  message?: string;
  custom_token?: string;
  new_device_cookie?: string;
  device_expires_at?: number;
}

export interface AdminAuthOps {
  revokeRefreshTokens: (uid: string) => Promise<void>;
  createCustomToken: (uid: string, claims: Record<string, unknown>) => Promise<string>;
}

export async function changePortalPassword(
  db: FirebaseFirestore.Firestore,
  adminAuth: AdminAuthOps,
  user: PortalAuthUser,
  input: PasswordChangeInput,
  deviceCookie?: string | null,
  req?: NextRequest,
  nowMs: number = Date.now()
): Promise<PasswordChangeResult> {
  const { current_password, new_password } = input;
  if (current_password === new_password) {
    return { ok: false, status: 400, code: 'SAME_PASSWORD' };
  }

  const userRef = db.collection('PortalUsers').doc(user.uid);
  const preUserDoc = await userRef.get();
  if (!preUserDoc.exists) return { ok: false, status: 403, code: 'PORTAL_FORBIDDEN' };

  const email = (preUserDoc.data()?.email as string) || '';
  const valRes = validatePortalPassword(new_password, email);
  if (!valRes.valid) {
    return { ok: false, status: 400, code: 'PASSWORD_INVALID', message: valRes.reason };
  }

  const credRef = userRef.collection('Private').doc('credential');
  const preCredDoc = await credRef.get();
  if (!preCredDoc.exists) return { ok: false, status: 401, code: 'INVALID_CREDENTIALS' };

  const preCred = preCredDoc.data() as StoredPortalCredential;
  const preCredVersion = preCred.cred_version ?? 1;

  let isCurrentValid = false;
  try {
    const vRes = await verifyPortalPassword(current_password, preCred);
    isCurrentValid = vRes.ok;
  } catch {
    isCurrentValid = false;
  }

  let newHashedCred: StoredPortalCredential | null = null;
  if (isCurrentValid) {
    newHashedCred = await hashPortalPassword(new_password);
  }

  const currentDeviceHash = deviceCookie
    ? crypto.createHash('sha256').update(deviceCookie).digest('hex')
    : null;
  const newDeviceCookie = crypto.randomBytes(32).toString('base64url');
  const newDeviceHash = crypto.createHash('sha256').update(newDeviceCookie).digest('hex');
  const devicesRef = userRef.collection('Private').doc('devices');

  const txRes = await db.runTransaction(async (tx) => {
    const [userSnap, credSnap, devicesSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(credRef),
      tx.get(devicesRef),
    ]);

    const currCred = credSnap.data() as StoredPortalCredential | undefined;
    if (!credSnap.exists || !currCred || (currCred.cred_version ?? 1) !== preCredVersion) {
      return { ok: false as const, status: 401, code: 'CREDENTIAL_CHANGED' };
    }

    const userData = userSnap.data() || {};
    const devicesData = devicesSnap.data() || {};
    const rawDevices = (Array.isArray(devicesData.devices) ? devicesData.devices : []) as TrustedDevice[];

    const isKnownDevice = Boolean(currentDeviceHash && findValidDevice(rawDevices, currentDeviceHash, nowMs));
    const lockState: LoginLockState = (userData.lock || devicesData.lock || {}) as LoginLockState;
    const ip = req ? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || '' : '';
    const sourceKeys = ip ? [`ip:${ip}`] : [];
    const budget = checkLoginBudget(lockState, sourceKeys, isKnownDevice, nowMs);
    if (!budget.allowed) {
      if (budget.reason === 'ACCOUNT_LOCKED') return { ok: false as const, status: 423, code: 'LOCKED' };
      return { ok: false as const, status: 429, code: 'TOO_MANY_REQUESTS' };
    }

    if (!isCurrentValid) {
      let nextDevices = rawDevices;
      if (currentDeviceHash) {
        const failRes = recordDeviceFailure(rawDevices, currentDeviceHash, nowMs);
        nextDevices = failRes.devices;
      }
      tx.set(devicesRef, { devices: nextDevices }, { merge: true });
      return { ok: false as const, status: 401, code: 'INVALID_CREDENTIALS', recordFail: true };
    }

    const newCredVersion = (currCred.cred_version ?? 1) + 1;
    const newSessionVersion = ((userData.session_version ?? user.session_version ?? 0) as number) + 1;
    const updatedDevices = rotatePasswordDevice(rawDevices, currentDeviceHash, newDeviceHash, nowMs);

    tx.update(userRef, { session_version: newSessionVersion, updated_at: new Date(nowMs).toISOString() });
    tx.set(credRef, { ...newHashedCred, cred_version: newCredVersion, updated_at: new Date(nowMs).toISOString() });
    tx.set(devicesRef, { devices: updatedDevices }, { merge: true });

    return {
      ok: true as const,
      status: 200,
      newSessionVersion,
      newDeviceCookie,
      device_expires_at: updatedDevices[0].expires_at,
    };
  });

  const company_code = (preUserDoc.data()?.company_code || user.company_code) as string;
  const client_id = (preUserDoc.data()?.client_id || user.client_id) as string;

  if (!txRes.ok) {
    if (txRes.recordFail) {
      await writePortalAccessLog(
        db,
        company_code,
        { portal_uid: user.uid, client_id, action: 'LOGIN_FAIL' },
        req
      );
    }
    return { ok: false, status: txRes.status, code: txRes.code };
  }

  await adminAuth.revokeRefreshTokens(user.uid);
  const customToken = await adminAuth.createCustomToken(user.uid, { portal: true, sv: txRes.newSessionVersion });
  await writePortalAccessLog(
    db,
    company_code,
    { portal_uid: user.uid, client_id, action: 'PASSWORD_CHANGE' },
    req
  );

  return {
    ok: true,
    status: 200,
    custom_token: customToken,
    new_device_cookie: txRes.newDeviceCookie,
    device_expires_at: txRes.device_expires_at,
  };
}
