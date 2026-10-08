import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash, randomBytes } from 'crypto';
import { validateCreateKeyBody, isRepresentative, createApiKey, listApiKeys } from './apiKeyAdmin';
import { API_KEY_RE } from './apiKeyToken';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';

const wormMock = vi.hoisted(() => ({ logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }) }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: wormMock.logWORMEvent }));

function makeStrictMockDb(opts: { killSwitch?: boolean; companyData?: any; keysDocs?: any[]; singleKeyDoc?: any }) {
  let writeCount = 0;
  const createdDocs: any[] = [];
  let readAfterWrite = false;
  const tx = {
    get: async (target: any) => {
      if (writeCount > 0) readAfterWrite = true;
      if (target._type === 'query') {
        return { docs: (opts.keysDocs || []).map((d) => ({ data: () => d, id: d.id || randomBytes(8).toString('hex') })) };
      }
      return { exists: opts.singleKeyDoc !== undefined, data: () => opts.singleKeyDoc };
    },
    create: (ref: any, data: any) => { writeCount++; createdDocs.push({ ref, data }); },
    update: () => { writeCount++; },
  };
  return {
    collection: (name: string) => ({
      doc: (id: string) => ({
        id,
        get: async () => {
          if (name === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: opts.killSwitch ?? true } }) };
          if (name === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
          if (name === 'Companies') return { exists: opts.companyData !== undefined, data: () => opts.companyData };
          if (name === 'PublicApiKeys') return { exists: opts.singleKeyDoc !== undefined, data: () => opts.singleKeyDoc };
          return { exists: false, data: () => null };
        },
      }),
      where: (field: string, op: string, val: any) => ({
        _type: 'query', field, op, val,
        get: async () => ({ docs: (opts.keysDocs || []).map((d) => ({ id: d.id || randomBytes(8).toString('hex'), data: () => d })) }),
      }),
    }),
    runTransaction: async (cb: any) => cb(tx),
    get writeCount() { return writeCount; },
    get createdDocs() { return createdDocs; },
    get readAfterWrite() { return readAfterWrite; },
  };
}

describe('apiKeyAdmin - Validation and Core Logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetIntegrationPolicyCache();
  });

  it("name이 ''·41자·숫자 → 400 (유효성 검사 실패)", () => {
    expect(validateCreateKeyBody({ name: '', scopes: ['read:items'], expires_in_days: 30 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'a'.repeat(41), scopes: ['read:items'], expires_in_days: 30 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 12345, scopes: ['read:items'], expires_in_days: 30 }).valid).toBe(false);
  });

  it('scopes가 []·모르는 값·중복·문자열 → 400 (유효성 검사 실패)', () => {
    expect(validateCreateKeyBody({ name: 'k', scopes: [], expires_in_days: 30 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'k', scopes: ['unknown:scope'], expires_in_days: 30 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'k', scopes: ['read:items', 'read:items'], expires_in_days: 30 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'k', scopes: 'read:items', expires_in_days: 30 }).valid).toBe(false);
  });

  it('expires 45·730·없음 → 400 (유효성 검사 실패)', () => {
    expect(validateCreateKeyBody({ name: 'k', scopes: ['read:items'], expires_in_days: 45 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'k', scopes: ['read:items'], expires_in_days: 730 }).valid).toBe(false);
    expect(validateCreateKeyBody({ name: 'k', scopes: ['read:items'] }).valid).toBe(false);
  });

  it('모르는 키 → 400 (유효성 검사 실패)', () => {
    expect(validateCreateKeyBody({ name: 'k', scopes: ['read:items'], expires_in_days: 30, unexpected: true }).valid).toBe(false);
  });

  it('isRepresentative: 대표 또는 master 직책만 허용', () => {
    expect(isRepresentative({ role: 'master' })).toBe(true);
    expect(isRepresentative({ rank: '대표' })).toBe(true);
    expect(isRepresentative({ role: 'staff', rank: '사원' })).toBe(false);
    expect(isRepresentative({ role: 'manager', rank: '부장' })).toBe(false);
    expect(isRepresentative(null)).toBe(false);
  });

  it('스위치 꺼짐 → 503, 쓰기 0', async () => {
    const db = makeStrictMockDb({ killSwitch: false });
    const res = await createApiKey(db, {
      company_code: 'C1', operatorUid: 'u1', body: { name: 'Key', scopes: ['read:items'], expires_in_days: 30 },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.status).toBe(503);
    expect(db.writeCount).toBe(0);
  });

  it('체험 → 403 PLAN_REQUIRED, 쓰기 0', async () => {
    const db = makeStrictMockDb({ killSwitch: true, companyData: { subscriptionStatus: 'EXPIRED' } });
    const res = await createApiKey(db, {
      company_code: 'C1', operatorUid: 'u1', body: { name: 'Key', scopes: ['read:items'], expires_in_days: 30 },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) { expect(res.status).toBe(403); expect(res.error).toBe('PLAN_REQUIRED'); }
    expect(db.writeCount).toBe(0);
  });

  it('활성 2개 → 409 KEY_LIMIT_REACHED, 쓰기 0(폐기·만료 키는 세지 않음)', async () => {
    const now = new Date('2026-10-08T00:00:00.000Z');
    const future = new Date('2026-12-01T00:00:00.000Z');
    const past = new Date('2026-09-01T00:00:00.000Z');
    const dbLimit = makeStrictMockDb({
      companyData: { subscriptionStatus: 'ACTIVE' },
      keysDocs: [{ id: 'k1', revoked: false, expires_at: future }, { id: 'k2', revoked: false, expires_at: future }],
    });
    const resLimit = await createApiKey(dbLimit, {
      company_code: 'C1', operatorUid: 'u1', body: { name: 'Key3', scopes: ['read:items'], expires_in_days: 30 }, now,
    });
    expect(resLimit.ok).toBe(false);
    if (!resLimit.ok) { expect(resLimit.status).toBe(409); expect(resLimit.error).toBe('KEY_LIMIT_REACHED'); }
    expect(dbLimit.writeCount).toBe(0);

    const dbAllow = makeStrictMockDb({
      companyData: { subscriptionStatus: 'ACTIVE' },
      keysDocs: [{ id: 'k1', revoked: true, expires_at: future }, { id: 'k2', revoked: false, expires_at: past }],
    });
    const resAllow = await createApiKey(dbAllow, {
      company_code: 'C1', operatorUid: 'u1', body: { name: 'KeyNew', scopes: ['read:items'], expires_in_days: 30 }, now,
    });
    expect(resAllow.ok).toBe(true);
    expect(dbAllow.writeCount).toBe(1);
    expect(dbAllow.readAfterWrite).toBe(false);
  });

  it('성공 → 토큰 정규식 검증, hash sha256 일치, 문서에 토큰/secret 없음, WORM 인자에 토큰/hash 없음', async () => {
    const now = new Date('2026-10-08T00:00:00.000Z');
    const db = makeStrictMockDb({ companyData: { subscriptionStatus: 'ACTIVE' }, keysDocs: [] });
    const res = await createApiKey(db, {
      company_code: 'C1', operatorUid: 'u1', body: { name: 'ProdKey', scopes: ['read:items', 'read:clients'], expires_in_days: 30 }, now,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(API_KEY_RE.test(res.token)).toBe(true);
      const expectedHash = createHash('sha256').update(res.token).digest('hex');
      const doc = db.createdDocs[0].data;
      expect(doc.key_hash).toBe(expectedHash);
      expect(doc.token).toBeUndefined();
      expect(doc.secret).toBeUndefined();
      expect(wormMock.logWORMEvent).toHaveBeenCalledTimes(1);
      const wormCall = wormMock.logWORMEvent.mock.calls[0][0];
      expect(wormCall.token).toBeUndefined();
      expect(wormCall.hash).toBeUndefined();
      expect(wormCall.after_state).toEqual({ name: 'ProdKey', scopes: ['read:items', 'read:clients'], expires_at: expect.any(String) });
    }
  });

  it('GET 응답에 hash·token이 없고, 날짜가 바뀐 usage는 0으로 보인다', async () => {
    const now = new Date('2026-10-08T00:00:00.000Z');
    const db = makeStrictMockDb({
      companyData: { subscriptionStatus: 'ACTIVE' },
      keysDocs: [{
        id: 'k1', name: 'Key1', last4: '1234', scopes: ['read:items'],
        key_hash: randomBytes(32).toString('hex'), token: randomBytes(24).toString('base64url'),
        usage: { day: '2020-01-01', requests: 50, reads: 500 },
      }],
    });
    const res = await listApiKeys(db, 'C1', now);
    expect(res.keys.length).toBe(1);
    const key = res.keys[0];
    expect((key as any).hash).toBeUndefined();
    expect((key as any).key_hash).toBeUndefined();
    expect((key as any).token).toBeUndefined();
    expect(key.usage.requests).toBe(0);
    expect(key.usage.reads).toBe(0);
  });
});
