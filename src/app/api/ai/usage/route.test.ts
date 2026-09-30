import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/ai/usage', () => {
  let mockCompData: any;
  let mockLogs: any[];
  let mockUsers: Record<string, any>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-15T03:00:00Z'));
    vi.clearAllMocks();
    mockCompData = { ai_token_balance: 5000 };
    mockLogs = [
      {
        id: 'log1',
        feature: 'summarize',
        tokens: 10,
        uid: 'user-emp',
        created_at: new Date('2026-09-01T10:00:00Z'),
        month: '2026-09',
      },
      {
        id: 'log2',
        feature: 'ai_advanced',
        tokens: 10,
        uid: 'user-other',
        created_at: new Date('2026-09-02T10:00:00Z'),
        month: '2026-09',
      },
    ];
    mockUsers = {
      'user-emp': { name: '김사원' },
      'user-other': { name: '이대표' },
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => mockCompData,
              }),
              collection: vi.fn((subCol: string) => {
                if (subCol === 'AiUsageLogs') {
                  return {
                    where: vi.fn((field: string, op: string, val: any) => {
                      let filtered = mockLogs.filter((l) => (l as any)[field] === val);
                      return {
                        where: vi.fn((f2: string, op2: string, v2: any) => ({
                          get: vi.fn().mockResolvedValue({
                            docs: filtered.filter((l) => (l as any)[f2] === v2).map((l) => ({ id: l.id, data: () => l })),
                          }),
                        })),
                        get: vi.fn().mockResolvedValue({
                          docs: filtered.map((l) => ({ id: l.id, data: () => l })),
                        }),
                      };
                    }),
                    orderBy: vi.fn(() => ({
                      limit: vi.fn(() => ({
                        get: vi.fn().mockResolvedValue({
                          docs: mockLogs.map((l) => ({ id: l.id, data: () => l })),
                        }),
                      })),
                    })),
                    get: vi.fn().mockResolvedValue({
                      docs: mockLogs.map((l) => ({ id: l.id, data: () => l })),
                    }),
                  };
                }
                return {};
              }),
            })),
          };
        }
        if (colName === 'Users') {
          return {
            doc: vi.fn((uId: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: !!mockUsers[uId],
                data: () => mockUsers[uId] || null,
              }),
            })),
          };
        }
        return {};
      }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function makeReq() {
    return new NextRequest('http://localhost/api/ai/usage');
  }

  it('인증 없음 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(makeReq());
    expect(res.status).toBe(401);
  });

  it('잔액 필드 없음 -> 10000 기본값 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-master',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    mockCompData = {}; // ai_token_balance 없음
    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.balance).toBe(10000);
  });

  it('master 역할: 회사 전체 로그 및 이번 달 합계 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-master',
      userData: { company_code: 'COMP_A', role: 'master' },
    });
    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isCompanyWide).toBe(true);
    expect(body.monthlyUsageByFeature.total).toBe(20);
    expect(body.recentLogs.length).toBe(2);
    expect(body.recentLogs[0].userName).toBe('김사원');
    expect(body.recentLogs[1].userName).toBe('이대표');
  });

  it('사원(일반): 본인 것만 반환 (다른 사원 로그 제외)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-emp',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isCompanyWide).toBe(false);
    expect(body.monthlyUsageByFeature.total).toBe(10);
    expect(body.monthlyUsageByFeature.summarize).toBe(10);
    expect(body.recentLogs.every((l: any) => l.uid === 'user-emp')).toBe(true);
  });
});
