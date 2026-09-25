import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  adminDb: {},
  getBackupBucket: vi.fn(),
  adminStorage: {},
  getAdminApp: vi.fn(),
}));

import {
  isSensitiveField,
  isExcludedCollection,
  sanitizeDocumentData,
  exportCompanyData,
  MAX_DOCUMENT_LIMIT,
} from './exportCompanyData';

const mkDoc = (id: string, path: string, data: any, subColls: any[] = []) => ({
  id,
  ref: { path, listCollections: vi.fn().mockResolvedValue(subColls) },
  data: () => data,
});

const mkColl = (id: string, docs: any[]) => ({
  id,
  path: `col_${id}`,
  limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: docs.length === 0, docs }) }),
});

describe('exportCompanyData tests (attempt 2)', () => {
  it('isSensitiveField detects keywords and preserves ai_token_balance', () => {
    ['client_secret', 'SECRET', 'jwt_secret', 'password', 'PASSWORD_HASH', 'passwd',
      'api_key', 'apiKey', 'access_token', 'accessToken', 'refresh_token', 'refreshToken',
      'id_token', 'idToken', 'fcm_token', 'fcmToken', 'fcmTokens', 'fcm_tokens',
      'billingKey', 'billing_key', 'mfa_secret', 'mfa_code', 'mfa_backup_code_hashes',
    ].forEach(k => expect(isSensitiveField(k), `${k} should be sensitive`).toBe(true));

    ['ai_token_balance', 'client_name', 'amount', 'created_at', 'order_id', 'mfaEnabled'].forEach(
      k => expect(isSensitiveField(k), `${k} should NOT be sensitive`).toBe(false)
    );
  });

  it('sanitizeDocumentData strips sensitive fields, keeps ai_token_balance, and converts Dates', () => {
    const d = new Date('2026-09-25T09:00:00.000Z');
    const res = sanitizeDocumentData({
      name: '코빌', ai_token_balance: 50000, apiKey: 'k', accessToken: 't', billingKey: 'b',
      mfa_secret: 's', created_at: { toDate: () => d }, updated_at: d,
      profile: { email: 'a@b.com', mfaEnabled: true, nested_ai_token_balance: 100, password_hash: 'p' },
    });
    expect(res).toEqual({
      name: '코빌', ai_token_balance: 50000, created_at: d.toISOString(), updated_at: d.toISOString(),
      profile: { email: 'a@b.com', mfaEnabled: true, nested_ai_token_balance: 100 },
    });
  });

  it('isExcludedCollection filters Backups, IdempotentKeys, Idempotent_Hashes, and Private at any depth', () => {
    ['Backups', 'IdempotentKeys', 'Idempotent_Hashes', 'Private', 'private'].forEach(
      c => expect(isExcludedCollection(c)).toBe(true)
    );
    ['SalesOrders', 'Clients', 'Lists', 'Items'].forEach(c => expect(isExcludedCollection(c)).toBe(false));
  });

  it('recursively exports up to depth 4 with NDJSON path, skipping Private and depth > 4', async () => {
    const tooDeep = mkColl('TooDeep', [mkDoc('TD1', 'COMP/L1/I1/S1/D1/TooDeep/TD1', {})]);
    const details = mkColl('Details', [mkDoc('D1', 'COMP/L1/I1/S1/Details/D1', { d: 1 }, [tooDeep])]);
    const subItems = mkColl('SubItems', [mkDoc('S1', 'COMP/L1/I1/SubItems/S1', { s: 1 }, [details])]);
    const items = mkColl('Items', [mkDoc('I1', 'COMP/L1/Items/I1', { i: 1 }, [subItems])]);
    const priv = { id: 'Private', limit: vi.fn() };
    const lists = mkColl('Lists', [mkDoc('L1', 'COMP/Lists/L1', { l: 1, ai_token_balance: 10 }, [items, priv])]);
    const compRef = {
      path: 'Companies/COMP', get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ name: 'C', ai_token_balance: 99 }) }),
      listCollections: vi.fn().mockResolvedValue([lists]),
    };
    const db: any = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(compRef) }) };
    let saved: Buffer | null = null;
    const bucket: any = { file: vi.fn().mockReturnValue({ save: vi.fn().mockImplementation(b => { saved = b; }) }) };

    const res = await exportCompanyData('COMP', 'bk_1', db, bucket);
    expect(priv.limit).not.toHaveBeenCalled();
    expect(tooDeep.limit).not.toHaveBeenCalled();
    expect(res.totalCount).toBe(5);
    const parsed = saved!.toString('utf-8').trim().split('\n').map(l => JSON.parse(l));
    expect(parsed).toHaveLength(5);
    expect(parsed[0]).toMatchObject({ collection: 'Companies', path: 'Companies/COMP', data: { ai_token_balance: 99 } });
    expect(parsed[1]).toMatchObject({ collection: 'Lists', path: 'COMP/Lists/L1', data: { ai_token_balance: 10 } });
    expect(parsed[4]).toMatchObject({ collection: 'Details', path: 'COMP/L1/I1/S1/Details/D1' });
  });

  it('throws 문서 수 상한 초과 and aborts without saving if document limit is exceeded', async () => {
    expect(MAX_DOCUMENT_LIMIT).toBe(100000);
    const bigColl = {
      id: 'Big', limit: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          empty: false, docs: Array.from({ length: 100001 }, (_, i) => ({ id: `${i}`, ref: { path: `p/${i}` }, data: () => ({}) })),
        }),
      }),
    };
    const compRef = { path: 'C/1', get: vi.fn().mockResolvedValue({ exists: false }), listCollections: vi.fn().mockResolvedValue([bigColl]) };
    const db: any = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(compRef) }) };
    const file = { save: vi.fn() };
    await expect(exportCompanyData('1', 'bk', db, { file: () => file })).rejects.toThrow('문서 수 상한 초과');
    expect(file.save).not.toHaveBeenCalled();
  });

  it('correctly handles 1,001 documents across multiple pages and includes path', async () => {
    const docs = Array.from({ length: 1001 }, (_, i) => ({
      id: `d_${i}`, ref: { path: `COMP/P/d_${i}` }, data: () => ({ i, secret_val: 'omit' }),
    }));
    const coll = {
      id: 'P',
      limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, docs: docs.slice(0, 500) }) }),
      startAfter: vi.fn().mockImplementation(last => ({
        limit: vi.fn().mockImplementation(sz => {
          const idx = Number(last.id.replace('d_', ''));
          const next = docs.slice(idx + 1, idx + 1 + sz);
          return { get: vi.fn().mockResolvedValue({ empty: next.length === 0, docs: next }) };
        }),
      })),
    };
    const compRef = {
      path: 'Companies/C', get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ name: 'C' }) }),
      listCollections: vi.fn().mockResolvedValue([coll]),
    };
    const db: any = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(compRef) }) };
    let saved: Buffer | null = null;
    const res = await exportCompanyData('C', 'bk_p', db, { file: () => ({ save: vi.fn().mockImplementation(b => { saved = b; }) }) });
    expect(res.totalCount).toBe(1002);
    const lines = saved!.toString('utf-8').trim().split('\n').map(l => JSON.parse(l));
    expect(lines).toHaveLength(1002);
    expect(lines[1]).toMatchObject({ collection: 'P', id: 'd_0', path: 'COMP/P/d_0' });
    expect(lines[1].data.secret_val).toBeUndefined();
  });
});
