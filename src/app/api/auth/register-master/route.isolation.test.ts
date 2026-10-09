import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

import { POST } from './route';

function createReq(body: any, token = 'valid-token') {
  return new NextRequest('http://localhost:3000/api/auth/register-master', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/register-master branch isolation & HQ creation (BRV1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('새 회사 생성 시 branch_isolation: true 로 설정되고 Branches/HQ 문서가 1회 생성된다', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'master-uid-isolation',
      email: 'isolation@test.com',
    });

    const setCalls: Array<[any, any]> = [];
    const runTransaction = vi.fn(async (cb) =>
      cb({
        get: vi.fn(async () => ({ exists: false })),
        set: vi.fn((ref, data) => {
          setCalls.push([ref, data]);
        }),
      })
    );

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((docId) => ({
          id: docId || 'gen-id',
          colName,
          collection: vi.fn((subColName) => ({
            doc: vi.fn((subDocId) => ({
              id: subDocId || 'sub-doc',
              subColName,
              parentDocId: docId,
            })),
          })),
        })),
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn(async () => ({ empty: true, docs: [] })),
          })),
        })),
      })),
      runTransaction,
    });

    const res = await POST(
      createReq({
        companyName: 'Isolation Corp',
        userName: 'Master User',
        agreeTerms: true,
        agreePrivacy: true,
        agreeDpa: true,
      })
    );

    expect(res.status).toBe(200);

    // 1. Companies 문서 검증: branch_isolation: true 및 기존 필드 유지
    const companyCall = setCalls.find(([ref]) => ref.colName === 'Companies');
    expect(companyCall).toBeDefined();
    const companyData = companyCall![1];
    expect(companyData.branch_isolation).toBe(true);
    expect(companyData.company_name).toBe('Isolation Corp');
    expect(companyData.planType).toBe('FREE');
    expect(companyData.subscriptionStatus).toBe('TRIAL');
    expect(companyData.seat_assignment_started_at).toBeDefined();
    expect(companyData.master_uid).toBe('master-uid-isolation');

    // 2. Branches/HQ 문서 검증: 1회 생성 및 필드 일치
    const hqCall = setCalls.find(
      ([ref]) => ref.subColName === 'Branches' && ref.id === 'HQ'
    );
    expect(hqCall).toBeDefined();
    const hqData = hqCall![1];
    expect(hqData.name).toBe('본사');
    expect(hqData.status).toBe('ACTIVE');
    expect(hqData.is_hq).toBe(true);
    expect(hqData.created_at).toBeInstanceOf(Date);
  });
});
