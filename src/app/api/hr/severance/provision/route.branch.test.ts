import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    adminDb: {
      collection: vi.fn(),
      runTransaction: vi.fn(),
    },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('severance/provision branch isolation', () => {
  let mockSets: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    mockSets = [];
    mocks.checkCompanyModules.mockResolvedValue(true);

    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string) => ({
          doc: vi.fn((id?: string) => ({
            id: id || 'mock_severance_entry_id',
            collectionName: colName,
            get: vi.fn().mockResolvedValue({ exists: false, data: () => undefined }),
          })),
        })),
      })),
    });

    mocks.adminDb.runTransaction.mockImplementation(async (cb: any) => {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: false, data: () => undefined }),
        set: vi.fn((ref: any, data: any) => {
          mockSets.push({ ref, data });
        }),
      };
      return cb(tx);
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/severance/provision', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-token',
        'Idempotency-Key': 'key-sev-branch-01',
      },
      body: JSON.stringify(body),
    });

  const validPayload = {
    provision_amount: 5000000,
    description: '기말 퇴직급여충당부채 자동 설정 전표',
  };

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u_ceo_b1',
      userData: { company_code: 'COMP-A', role: 'admin', rank: '대표', branch_uid: 'B1' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const jeSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet).toBeDefined();
    expect(jeSet.data.branch_uid).toBe('B1');
    expect(jeSet.data).toEqual({
      type: 'MANUAL',
      date: expect.any(String),
      description: '기말 퇴직급여충당부채 자동 설정 전표',
      total_amount: 5000000,
      lines: [
        { account_code: '806', account_name: '퇴직급여', debit: 5000000, credit: 0 },
        { account_code: '295', account_name: '퇴직급여충당부채', debit: 0, credit: 5000000 },
      ],
      status: 'DRAFT',
      source: 'SEVERANCE_PROVISION',
      created_by: 'u_ceo_b1',
      created_at: 'server-timestamp',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u_ceo_hq',
      userData: { company_code: 'COMP-A', role: 'admin', rank: '대표' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const jeSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet).toBeDefined();
    expect(jeSet.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u_ceo_b2',
      userData: { company_code: 'COMP-A', role: 'admin', rank: '대표', branch_uid: 'B2' },
    });

    const res = await POST(createReq({ ...validPayload, branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    const jeSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet).toBeDefined();
    expect(jeSet.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid: 'u_staff',
      userData: { company_code: 'COMP-A', role: 'member', rank: '사원' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(mockSets).toHaveLength(0);
  });
});
