import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const createTxMock = () => {
    let written = false;
    return {
      get: vi.fn(async (ref: any) => {
        if (written) throw new Error('Firestore transactions require all reads to be executed before writes.');
        return ref.get();
      }),
      set: vi.fn((ref: any, data: any) => {
        written = true;
        return ref.set(data);
      }),
    };
  };
  const tx = vi.fn(async (cb: any) => cb(createTxMock()));
  return {
    txMock: tx,
    createTxMock,
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    mockDb: { collection: vi.fn(), runTransaction: tx },
    mockCompanyDoc: { collection: vi.fn() },
    mockEntryDoc: { id: 'entry_sev_123', set: vi.fn() },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/hr/severance/provision', () => {
  let idempotencyMap: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    idempotencyMap = new Map();
    mocks.mockDb.runTransaction = mocks.txMock;
    mocks.mockDb.collection.mockImplementation((c: string) => c === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {});
    mocks.mockCompanyDoc.collection.mockImplementation((c: string) => {
      if (c === 'JournalEntries') return { doc: vi.fn(() => mocks.mockEntryDoc) };
      if (c === 'System_Idempotency_Logs') {
        return {
          doc: vi.fn((id: string) => ({
            id,
            get: vi.fn(async () => ({ exists: idempotencyMap.has(id), data: () => idempotencyMap.get(id) })),
            set: vi.fn(async (d: any) => { idempotencyMap.set(id, d); }),
          })),
        };
      }
      return {};
    });
  });

  it('전표 lines 차변 806 / 대변 295 차대 일치 및 source SEVERANCE_PROVISION', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_master', userData: { company_code: 'COMP_001', role: 'master', rank: '대표' },
    });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-sev-normal-01' },
      body: JSON.stringify({ provision_amount: 15000000, description: '2026년 기말 퇴직급여충당부채 설정' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_entry_id).toBe('entry_sev_123');
    expect(body.provision_amount).toBe(15000000);

    expect(mocks.mockEntryDoc.set).toHaveBeenCalledTimes(1);
    const savedData = mocks.mockEntryDoc.set.mock.calls[0][0];
    expect(savedData.type).toBe('MANUAL');
    expect(savedData.status).toBe('DRAFT');
    expect(savedData.source).toBe('SEVERANCE_PROVISION');
    expect(savedData.total_amount).toBe(15000000);
    expect(savedData.created_at).toBe('server-timestamp');

    // 차변 806, 대변 295 차대 일치
    expect(savedData.lines).toHaveLength(2);
    const debitLine = savedData.lines.find((l: any) => l.account_code === '806');
    const creditLine = savedData.lines.find((l: any) => l.account_code === '295');
    expect(debitLine).toBeDefined();
    expect(debitLine.account_name).toBe('퇴직급여');
    expect(debitLine.debit).toBe(15000000);
    expect(debitLine.credit).toBe(0);
    expect(creditLine).toBeDefined();
    expect(creditLine.account_name).toBe('퇴직급여충당부채');
    expect(creditLine.credit).toBe(15000000);
    expect(creditLine.debit).toBe(0);

    // 최상위 debit/credit/account_code 없어야 함
    expect(savedData.debit).toBeUndefined();
    expect(savedData.credit).toBeUndefined();
    expect(savedData.account_code).toBeUndefined();
  });

  it('충당금 0 이하 요청 시 400 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_master', userData: { company_code: 'COMP_001', role: 'master' },
    });
    const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-sev-zero-01' },
      body: JSON.stringify({ provision_amount: 0 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.mockEntryDoc.set).not.toHaveBeenCalled();
  });

  it('Idempotency-Key 누락 또는 규격 불일치 시 400 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user_master', userData: { company_code: 'COMP_001', role: 'master' } });

    // 헤더 누락
    const resMissing = await POST(new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', body: JSON.stringify({ provision_amount: 5000000 }),
    }));
    expect(resMissing.status).toBe(400);
    expect((await resMissing.json()).error).toContain('Idempotency-Key');

    // 8자 미만 (규격 위반)
    const resShort = await POST(new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', headers: { 'Idempotency-Key': 'short' }, body: JSON.stringify({ provision_amount: 5000000 }),
    }));
    expect(resShort.status).toBe(400);
    expect((await resShort.json()).error).toContain('Idempotency-Key');
    expect(mocks.mockEntryDoc.set).not.toHaveBeenCalled();
  });

  it('퇴직충당 같은 키 재요청 → 전표 1건 (동일 Idempotency-Key 재요청 시 기존 전표 id 반환 및 새 전표 작성 0회)', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user_master', userData: { company_code: 'COMP_001', role: 'master', rank: '대표' } });
    const req1 = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', headers: { 'Idempotency-Key': 'key-idemp-sev-repeat-01' }, body: JSON.stringify({ provision_amount: 8000000 }),
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(body1.journal_entry_id).toBe('entry_sev_123');
    expect(mocks.mockEntryDoc.set).toHaveBeenCalledTimes(1);

    const req2 = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST', headers: { 'Idempotency-Key': 'key-idemp-sev-repeat-01' }, body: JSON.stringify({ provision_amount: 8000000 }),
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.success).toBe(true);
    expect(body2.journal_entry_id).toBe('entry_sev_123');
    expect(body2.idempotent).toBe(true);
    expect(body2.provision_amount).toBe(8000000);
    expect(mocks.mockEntryDoc.set).toHaveBeenCalledTimes(1);
    expect(mocks.mockDb.runTransaction).toHaveBeenCalledTimes(2);
  });

  it('금액이 음수, 소수점 또는 문자열일 때 400 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user_master',
      userData: { company_code: 'COMP_001', role: 'master' },
    });

    for (const invalidAmount of [-1000, 1000.5, '5000000', null, undefined]) {
      const req = new NextRequest('http://localhost:3000/api/hr/severance/provision', {
        method: 'POST',
        headers: { 'Idempotency-Key': 'key-invalid-amount-test' },
        body: JSON.stringify({ provision_amount: invalidAmount }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('양의 정수');
    }
    expect(mocks.mockEntryDoc.set).not.toHaveBeenCalled();
  });
});
