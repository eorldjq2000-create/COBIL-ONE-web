import crypto from 'crypto';
import type { CodefEnv } from './codefConfig';
import { CodefError } from './codefClient';

export interface CodefConnectedAccount {
  organization: string;
  kind?: 'CARD' | 'BANK';
  login_type: '1';
  login_type_level?: string;
  client_type_level?: string;
  connected_at: string;
  connected_by: string;
  consent_version?: string;
  consented_at?: string;
  consented_by?: string;
  account_hash?: string;
  account_no?: string;
  alias?: string;
}

export function computeAccountHash(accountNo: string): string {
  const clean = String(accountNo || '').trim();
  const secret = process.env.CODEF_DATA_KEY || process.env.FIREBASE_PRIVATE_KEY || 'cobil-codef-secret';
  return crypto.createHmac('sha256', secret).update(clean).digest('hex').slice(0, 16);
}

export function computeLegacyAccountHash(accountNo: string): string {
  const clean = String(accountNo || '').trim();
  return crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16);
}

export function matchAccountHash(storedHash: string | undefined | null, accountNoOrHash: string): boolean {
  if (!storedHash) return false;
  if (storedHash === accountNoOrHash) return true;
  const hmac = computeAccountHash(accountNoOrHash);
  const legacy = computeLegacyAccountHash(accountNoOrHash);
  return storedHash === hmac || storedHash === legacy;
}

export interface CodefLastSync {
  started_at: string;
  finished_at: string;
  status: 'OK' | 'PARTIAL' | 'ERROR';
  error_code?: string;
  range: { start: string; end: string };
  written: number;
  skipped: number;
}

export interface CodefConnectionDoc {
  connected_id_enc: string;
  env: CodefEnv;
  accounts: CodefConnectedAccount[];
  last_sync?: CodefLastSync;
  last_success_end?: string;
  daily?: { date: string; count: number };
  sync_lock_until?: any;
  codef_delete_pending?: boolean;
}

export function validateDataKey(): Buffer {
  const rawKey = process.env.CODEF_DATA_KEY;
  if (!rawKey || String(rawKey).trim() === '') {
    throw new CodefError('CODEF_DATA_KEY_MISSING', 503, '서버 보안 키(CODEF_DATA_KEY)가 설정되지 않았습니다.');
  }
  const trimmed = String(rawKey).trim();
  if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    throw new CodefError('CODEF_DATA_KEY_INVALID', 503, '서버 보안 키(CODEF_DATA_KEY)는 32바이트 hex(64자)여야 합니다.');
  }
  return Buffer.from(trimmed, 'hex');
}

export function encryptConnectedId(connectedId: string): string {
  const key = validateDataKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(connectedId, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}

export function decryptConnectedId(encryptedStr: string): string {
  const key = validateDataKey();
  const parts = (encryptedStr || '').split(':');
  if (parts.length !== 3) throw new CodefError('CODEF_ENCRYPTION_ERROR', 503, '연결 식별자 복호화 형식이 올바르지 않습니다.');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[0], 'hex'));
    decipher.setAuthTag(Buffer.from(parts[1], 'hex'));
    return decipher.update(Buffer.from(parts[2], 'hex')) + decipher.final('utf8');
  } catch {
    throw new CodefError('CODEF_ENCRYPTION_ERROR', 503, '연결 식별자 복호화에 실패했습니다.');
  }
}

export async function getConnectionDocRef(company_code: string, adminDbInstance?: any) {
  let db = adminDbInstance;
  if (!db || typeof db.collection !== 'function') {
    const { adminDb } = await import('@/lib/firebaseAdmin');
    db = adminDb;
  }
  return db.collection('Companies').doc(company_code).collection('server_private').doc('codef_card');
}

export async function getConnectionDoc(company_code: string, adminDbInstance?: any): Promise<CodefConnectionDoc | null> {
  const ref = await getConnectionDocRef(company_code, adminDbInstance);
  const snap = await ref.get();
  if (!snap || !snap.exists) return null;
  return (typeof snap.data === 'function' ? snap.data() : snap.data) as CodefConnectionDoc;
}

export function getAccountsByKind(accounts: CodefConnectedAccount[] = [], kind: 'CARD' | 'BANK'): CodefConnectedAccount[] {
  return accounts.filter((a) => (a.kind || 'CARD') === kind);
}

function stripUndefinedKeys<T extends Record<string, any>>(obj: T): T {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) result[key] = value;
  }
  return result as T;
}

export async function saveConnectionAccount(
  company_code: string, account: CodefConnectedAccount, connectedId: string, env: CodefEnv, adminDbInstance?: any
): Promise<void> {
  const ref = await getConnectionDocRef(company_code, adminDbInstance);
  const existing = await getConnectionDoc(company_code, adminDbInstance);
  const targetKind = account.kind || 'CARD';
  const filteredAccounts = (existing?.accounts || [])
    .filter((a) => {
      const aKind = a.kind || 'CARD';
      if (aKind !== targetKind) return true;
      if (targetKind === 'BANK') {
        const aHash = a.account_hash;
        const targetHash = account.account_hash;
        if (aHash && targetHash) return aHash !== targetHash;
        // 해시 없는 기존 계좌는 덮어쓰지 말고 별도 항목으로 유지한다
        return true;
      }
      return a.organization !== account.organization;
    })
    .map((a) => stripUndefinedKeys(a));
  filteredAccounts.push(stripUndefinedKeys({ ...account, kind: targetKind }));
  await ref.set({
    connected_id_enc: encryptConnectedId(connectedId), env, accounts: filteredAccounts, codef_delete_pending: false,
  }, { merge: true });
}

export async function removeConnectionAccount(
  company_code: string,
  organization: string,
  adminDbInstance?: any,
  kind?: 'CARD' | 'BANK',
  accountIdentifier?: string
): Promise<{ remainingAccounts: number }> {
  const ref = await getConnectionDocRef(company_code, adminDbInstance);
  const existing = await getConnectionDoc(company_code, adminDbInstance);
  if (!existing) return { remainingAccounts: 0 };

  const targetKind = kind || 'CARD';
  const filtered = (existing.accounts || []).filter((a) => {
    const aKind = a.kind || 'CARD';
    if (aKind !== targetKind) return true;
    if (a.organization !== organization) return true;

    // BANK 인 경우 계좌 단위 해제 (accountIdentifier: hash or accountNo)
    if (targetKind === 'BANK' && accountIdentifier) {
      if (matchAccountHash(a.account_hash, accountIdentifier)) {
        return false;
      }
      if (a.account_no && a.account_no === accountIdentifier) {
        return false;
      }
      return true;
    }

    return false;
  });
  if (filtered.length === 0) {
    const { FieldValue } = await import('firebase-admin/firestore');
    await ref.update({ accounts: [], connected_id_enc: FieldValue.delete() });
    return { remainingAccounts: 0 };
  }
  await ref.update({ accounts: filtered });
  return { remainingAccounts: filtered.length };
}

export async function acquireSyncLockAndCheckLimit(
  company_code: string, dailyLimit: number, todayKst: string, adminDbInstance?: any
): Promise<{ connection: CodefConnectionDoc; newDailyCount: number }> {
  let db = adminDbInstance;
  if (!db) {
    const { adminDb } = await import('@/lib/firebaseAdmin');
    db = adminDb;
  }
  const ref = await getConnectionDocRef(company_code, db);

  return db.runTransaction(async (transaction: any) => {
    const snap = await transaction.get(ref);
    if (!snap || !snap.exists) throw new CodefError('CODEF_NOT_CONNECTED', 404, '연결된 계정이 없습니다.');
    const data = (typeof snap.data === 'function' ? snap.data() : snap.data) as CodefConnectionDoc;
    const now = Date.now();
    if (data.sync_lock_until) {
      const lockMs = typeof data.sync_lock_until.toMillis === 'function'
        ? data.sync_lock_until.toMillis()
        : (data.sync_lock_until.seconds ? data.sync_lock_until.seconds * 1000 : Number(data.sync_lock_until) || 0);
      if (lockMs > now) throw new CodefError('SYNC_IN_PROGRESS', 409, '이미 조회가 진행 중입니다. 잠시 후 다시 시도해 주세요.');
    }
    const daily = data.daily?.date === todayKst ? data.daily : { date: todayKst, count: 0 };
    if (daily.count >= dailyLimit) throw new CodefError('DAILY_LIMIT', 429, '오늘 동기화 횟수를 모두 소진했습니다.');
    const newDailyCount = daily.count + 1;
    const { Timestamp } = await import('firebase-admin/firestore');
    transaction.update(ref, {
      'daily.date': todayKst, 'daily.count': newDailyCount, sync_lock_until: Timestamp.fromMillis(now + 6 * 60 * 1000),
    });
    return { connection: data, newDailyCount };
  });
}

export async function releaseSyncLock(
  company_code: string, updates: Partial<CodefConnectionDoc>, adminDbInstance?: any
): Promise<void> {
  const ref = await getConnectionDocRef(company_code, adminDbInstance);
  await ref.update({ ...updates, sync_lock_until: null });
}
