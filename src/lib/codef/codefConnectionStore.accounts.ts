import crypto from 'crypto';
import type { CodefEnv } from './codefConfig';
import {
  getConnectionDocRef,
  getConnectionDoc,
  encryptConnectedId,
} from './codefConnectionStore';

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
