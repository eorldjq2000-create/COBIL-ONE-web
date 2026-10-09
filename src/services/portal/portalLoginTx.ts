import crypto from 'crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { checkLoginBudget, recordLoginFailure, recordLoginSuccess, LoginLockState } from '@/lib/portal/loginBudget';
import { findValidDevice, rotateOrRegisterDevice, recordDeviceFailure, pruneDevices, TrustedDevice } from '@/lib/portal/deviceTrust';
import type { StoredPortalCredential } from '@/lib/portal/password';

export interface DecideLoginTxInput {
  credVersionSeen: number;
  hashOk: boolean;
  deviceHash?: string | null;
  sourceKeys: { ip?: string; net?: string };
  nowMs: number;
  newCred?: StoredPortalCredential;
  newDeviceCookie?: string;
}

export interface DecideLoginTxResult {
  allowed: boolean;
  status: string | number;
  httpStatus: number;
  userStatus?: string;
  code?: string;
  message?: string;
  waitMs?: number;
  retryAfterSec?: number;
  lockMinutes?: number;
  session_version?: number;
  newDeviceCookie?: string;
  maxAgeSec?: number;
  company_code?: string;
  client_id?: string;
  log?: { action: string; flags?: string[]; ref_id?: string };
}

export async function decideLoginInTx(
  tx: Transaction,
  db: Firestore,
  uid: string,
  input: DecideLoginTxInput
): Promise<DecideLoginTxResult> {
  const userRef = db.collection('PortalUsers').doc(uid);
  const credRef = userRef.collection('Private').doc('credential');
  const devicesRef = userRef.collection('Private').doc('devices');

  const userSnap = await tx.get(userRef);
  const credSnap = await tx.get(credRef);
  const devicesSnap = await tx.get(devicesRef);

  if (!userSnap.exists) {
    return { allowed: false, status: 401, httpStatus: 401, code: 'INVALID_CREDENTIALS', message: '이메일 또는 비밀번호가 맞지 않습니다' };
  }

  const userData = userSnap.data() || {};
  const credData = (credSnap.data() || {}) as StoredPortalCredential;
  const devicesData = (devicesSnap.data() || {}) as { items?: TrustedDevice[] };
  const rawDevices: TrustedDevice[] = Array.isArray(devicesData.items) ? devicesData.items : [];

  const storedCredVersion = credData.cred_version ?? 1;
  if (storedCredVersion !== input.credVersionSeen) {
    return { allowed: false, status: 401, httpStatus: 401, code: 'CRED_VERSION_CHANGED', message: '이메일 또는 비밀번호가 맞지 않습니다' };
  }

  const validDevice = input.deviceHash ? findValidDevice(rawDevices, input.deviceHash, input.nowMs) : null;
  const isKnownDevice = validDevice !== null;
  const sourceKeyList = [input.sourceKeys.ip, input.sourceKeys.net].filter(Boolean) as string[];
  const currentLock: LoginLockState = (userData.lock as LoginLockState) || {};

  const budgetCheck = checkLoginBudget(currentLock, sourceKeyList, isKnownDevice, input.nowMs);
  if (!budgetCheck.allowed) {
    const waitMs = budgetCheck.waitMs;
    if (budgetCheck.reason === 'SOURCE_THROTTLED') {
      const retryMinutes = Math.max(1, Math.ceil(waitMs / 60000));
      return {
        allowed: false, status: 429, httpStatus: 429, code: 'RATE_LIMITED',
        message: `잠시 후 다시 시도해 주세요(${retryMinutes}분 뒤)`, waitMs, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)),
      };
    }
    const lockMinutes = Math.max(1, Math.ceil(waitMs / 60000));
    return {
      allowed: false, status: 423, httpStatus: 423, code: 'ACCOUNT_LOCKED',
      message: `여러 번 틀려 ${lockMinutes}분간 새 기기 로그인이 잠겼습니다. 이전에 로그인했던 기기에서는 계속 로그인할 수 있습니다`,
      waitMs, lockMinutes,
    };
  }

  if (!input.hashOk) {
    const failRes = recordLoginFailure(currentLock, sourceKeyList, isKnownDevice, input.nowMs);
    tx.update(userRef, { lock: failRes.newState });

    if (isKnownDevice && input.deviceHash) {
      const devFail = recordDeviceFailure(rawDevices, input.deviceHash, input.nowMs);
      tx.set(devicesRef, { items: devFail.devices });
    } else {
      const pruned = pruneDevices(rawDevices, input.nowMs);
      if (pruned.length !== rawDevices.length) tx.set(devicesRef, { items: pruned });
    }

    return {
      allowed: false, status: 401, httpStatus: 401, code: 'INVALID_CREDENTIALS',
      message: '이메일 또는 비밀번호가 맞지 않습니다', waitMs: failRes.waitMs,
      company_code: userData.company_code, client_id: userData.client_id,
      log: { action: failRes.accountLocked ? 'LOCKED' : 'LOGIN_FAIL' },
    };
  }

  if (userData.status === 'DISABLED') {
    return {
      allowed: false, status: 403, httpStatus: 403, userStatus: 'DISABLED', code: 'ACCOUNT_DISABLED',
      message: '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요', company_code: userData.company_code, client_id: userData.client_id,
    };
  }

  const { newState: successLock } = recordLoginSuccess(currentLock, sourceKeyList, input.nowMs);
  tx.update(userRef, { lock: successLock, last_login_at: new Date(input.nowMs).toISOString() });
  if (input.newCred) tx.set(credRef, input.newCred);

  let newDeviceCookie: string | undefined;
  let maxAgeSec: number | undefined;
  let isNewDevice = false;

  if (userData.status === 'ACTIVE') {
    newDeviceCookie = input.newDeviceCookie || crypto.randomBytes(32).toString('base64url');
    const newDeviceHash = crypto.createHash('sha256').update(newDeviceCookie).digest('hex');
    const rotateRes = rotateOrRegisterDevice(rawDevices, isKnownDevice ? input.deviceHash : null, newDeviceHash, input.nowMs);
    tx.set(devicesRef, { items: rotateRes.devices });
    isNewDevice = rotateRes.isNewDevice;
    maxAgeSec = Math.max(0, Math.floor((rotateRes.device.expires_at - input.nowMs) / 1000));
  }

  return {
    allowed: true, status: userData.status, httpStatus: 200, userStatus: userData.status,
    session_version: userData.session_version ?? 1, newDeviceCookie, maxAgeSec,
    company_code: userData.company_code, client_id: userData.client_id,
    log: { action: 'LOGIN', flags: isNewDevice ? ['NEW_DEVICE'] : undefined },
  };
}
