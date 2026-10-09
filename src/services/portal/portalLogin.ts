import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import type { NextRequest } from 'next/server';
import { checkRateLimit } from '@/lib/rateLimit';
import { normalizePortalEmail } from '@/lib/portal/portalEmail';
import { fakeVerifyPortalPassword, verifyPortalPassword, hashPortalPassword, StoredPortalCredential } from '@/lib/portal/password';
import { findValidDevice, TrustedDevice } from '@/lib/portal/deviceTrust';
import { writePortalAccessLog } from '@/lib/portal/portalAccessLog';
import { LoginLockState } from '@/lib/portal/loginBudget';
import { decideLoginInTx } from './portalLoginTx';

export class PortalLoginError extends Error {
  readonly status: number;
  readonly code: string;
  readonly waitMs?: number;
  readonly retryAfterSec?: number;
  readonly lockMinutes?: number;

  constructor(status: number, code: string, message: string, opts?: { waitMs?: number; retryAfterSec?: number; lockMinutes?: number }) {
    super(message);
    this.name = 'PortalLoginError';
    this.status = status;
    this.code = code;
    this.waitMs = opts?.waitMs;
    this.retryAfterSec = opts?.retryAfterSec;
    this.lockMinutes = opts?.lockMinutes;
  }
}

export function getClientSubnet(ip: string): string {
  if (ip.includes('.')) {
    const parts = ip.split('.');
    return parts.length >= 3 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : ip;
  }
  return ip.includes(':') ? `${ip.split(':').slice(0, 4).join(':')}::/64` : ip;
}

export function computeSourceKeys(ip: string | null | undefined): { ip?: string; net?: string } {
  if (!ip) return {};
  const ipHash = crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
  const netHash = crypto.createHash('sha256').update(getClientSubnet(ip)).digest('hex').slice(0, 16);
  return { ip: `ip:${ipHash}`, net: `net:${netHash}` };
}

export interface PortalLoginParams {
  body: unknown;
  cookieDeviceToken?: string | null;
  clientIp?: string | null;
  req?: NextRequest;
  nowMs?: number;
}

export interface PortalLoginResult {
  custom_token: string;
  status: 'ACTIVE' | 'PENDING_EMAIL';
  deviceCookie?: { value: string; maxAgeSec: number };
}

export async function portalLogin(db: Firestore, adminAuth: Auth, params: PortalLoginParams): Promise<PortalLoginResult> {
  const nowMs = params.nowMs ?? Date.now();
  const rawBody = params.body;
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    throw new PortalLoginError(400, 'INVALID_INPUT', '잘못된 요청 형식입니다');
  }
  const bodyObj = rawBody as Record<string, unknown>;
  const keys = Object.keys(bodyObj);
  if (keys.length !== 2 || !keys.includes('email') || !keys.includes('password') || typeof bodyObj.email !== 'string' || typeof bodyObj.password !== 'string') {
    throw new PortalLoginError(400, 'INVALID_INPUT', '잘못된 요청 형식입니다');
  }

  let normalizedEmail: string;
  try {
    normalizedEmail = normalizePortalEmail(bodyObj.email);
  } catch {
    throw new PortalLoginError(400, 'INVALID_EMAIL', '잘못된 이메일 형식입니다');
  }

  const pwCodePoints = Array.from(bodyObj.password.normalize('NFKC'));
  if (pwCodePoints.length < 1 || pwCodePoints.length > 128) {
    throw new PortalLoginError(400, 'INVALID_PASSWORD', '비밀번호 길이가 올바르지 않습니다');
  }

  const clientIp = params.clientIp;
  if (clientIp) {
    const ipRes = await checkRateLimit(`portal:login:ip:${clientIp}`, 30, 900);
    const netRes = await checkRateLimit(`portal:login:net:${getClientSubnet(clientIp)}`, 100, 900);
    if (!ipRes.success || !netRes.success) {
      const waitMs = Math.max(ipRes.success ? 0 : ipRes.reset - nowMs, netRes.success ? 0 : netRes.reset - nowMs);
      throw new PortalLoginError(429, 'RATE_LIMITED', `잠시 후 다시 시도해 주세요(${Math.max(1, Math.ceil(waitMs / 60000))}분 뒤)`, {
        waitMs, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)),
      });
    }
  }

  const userQuerySnap = await db.collection('PortalUsers').where('email', '==', normalizedEmail).limit(1).get();
  if (userQuerySnap.empty) {
    await fakeVerifyPortalPassword();
    throw new PortalLoginError(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 맞지 않습니다');
  }

  const uid = userQuerySnap.docs[0].id;
  const userData = userQuerySnap.docs[0].data();
  const userRef = db.collection('PortalUsers').doc(uid);
  const credSnap = await userRef.collection('Private').doc('credential').get();
  const devicesSnap = await userRef.collection('Private').doc('devices').get();
  if (!credSnap.exists) {
    await fakeVerifyPortalPassword();
    throw new PortalLoginError(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 맞지 않습니다');
  }

  const rawDevices = (devicesSnap.data()?.items as TrustedDevice[]) || [];
  const cookie = params.cookieDeviceToken;
  const deviceHash = cookie ? crypto.createHash('sha256').update(cookie).digest('hex') : null;
  const isKnownDevice = deviceHash ? findValidDevice(rawDevices, deviceHash, nowMs) !== null : false;
  const sourceKeys = computeSourceKeys(clientIp);
  const lock = (userData.lock as LoginLockState) || {};

  for (const k of [sourceKeys.ip, sourceKeys.net].filter(Boolean) as string[]) {
    const entry = lock.sources?.[k];
    if (entry?.until && entry.until > nowMs) {
      const waitMs = entry.until - nowMs;
      throw new PortalLoginError(429, 'RATE_LIMITED', `잠시 후 다시 시도해 주세요(${Math.max(1, Math.ceil(waitMs / 60000))}분 뒤)`, {
        waitMs, retryAfterSec: Math.max(1, Math.ceil(waitMs / 1000)),
      });
    }
  }
  if (!isKnownDevice && lock.nd_locked_until && lock.nd_locked_until > nowMs) {
    const waitMs = lock.nd_locked_until - nowMs;
    const lockMins = Math.max(1, Math.ceil(waitMs / 60000));
    throw new PortalLoginError(423, 'ACCOUNT_LOCKED', `여러 번 틀려 ${lockMins}분간 새 기기 로그인이 잠겼습니다. 이전에 로그인했던 기기에서는 계속 로그인할 수 있습니다`, {
      waitMs, lockMinutes: lockMins,
    });
  }

  const credData = credSnap.data() as StoredPortalCredential;
  const { ok: hashOk, needsRehash } = await verifyPortalPassword(bodyObj.password, credData);
  let newCred: StoredPortalCredential | undefined;
  if (needsRehash) {
    newCred = await hashPortalPassword(bodyObj.password);
    newCred.cred_version = credData.cred_version ?? 1;
  }

  const txResult = await db.runTransaction((tx) =>
    decideLoginInTx(tx, db, uid, { credVersionSeen: credData.cred_version ?? 1, hashOk, deviceHash, sourceKeys, nowMs, newCred })
  );

  if (!txResult.allowed) {
    if (txResult.log && txResult.company_code) {
      await writePortalAccessLog(db, txResult.company_code, {
        portal_uid: uid, client_id: txResult.client_id || '', action: txResult.log.action, flags: txResult.log.flags,
      }, params.req);
    }
    throw new PortalLoginError(txResult.httpStatus, txResult.code || 'UNAUTHORIZED', txResult.message || '', {
      waitMs: txResult.waitMs, retryAfterSec: txResult.retryAfterSec, lockMinutes: txResult.lockMinutes,
    });
  }

  const companySnap = await db.collection('Companies').doc(txResult.company_code!).get();
  if (!companySnap.exists) throw new PortalLoginError(403, 'COMPANY_INACTIVE', '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요');
  const cData = companySnap.data() || {};
  if (cData.status === 'DELETED' || cData.status === 'PURGED') throw new PortalLoginError(403, 'COMPANY_INACTIVE', '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요');
  if (cData.subscriptionStatus === 'EXPIRED') throw new PortalLoginError(403, 'COMPANY_SUSPENDED', '사용이 중지된 계정입니다. 판매 회사 담당자에게 문의하세요');

  const clientSnap = await db.collection('Companies').doc(txResult.company_code!).collection('Clients').doc(txResult.client_id!).get();
  if (!clientSnap.exists) throw new PortalLoginError(403, 'CLIENT_INACTIVE', '거래처 정보가 비활성 상태입니다.');
  const clData = clientSnap.data() || {};
  if (clData.is_deleted === true || clData.status === 'INACTIVE') throw new PortalLoginError(403, 'CLIENT_INACTIVE', '거래처 정보가 비활성 상태입니다.');

  const authUser = await adminAuth.getUser(uid);
  const authEmailNorm = authUser.email ? normalizePortalEmail(authUser.email) : '';
  if (authEmailNorm !== normalizedEmail) {
    await adminAuth.updateUser(uid, { email: normalizedEmail });
    await writePortalAccessLog(db, txResult.company_code!, {
      portal_uid: uid, client_id: txResult.client_id!, action: 'DENIED', ref_id: 'EMAIL_CHANGED',
    }, params.req);
  }

  const customToken = await adminAuth.createCustomToken(uid, { portal: true, sv: txResult.session_version });
  await writePortalAccessLog(db, txResult.company_code!, {
    portal_uid: uid, client_id: txResult.client_id!, action: 'LOGIN', flags: txResult.log?.flags,
  }, params.req);

  const deviceCookie = txResult.newDeviceCookie && txResult.maxAgeSec !== undefined
    ? { value: txResult.newDeviceCookie, maxAgeSec: txResult.maxAgeSec }
    : undefined;
  return { custom_token: customToken, status: txResult.userStatus as 'ACTIVE' | 'PENDING_EMAIL', deviceCookie };
}
