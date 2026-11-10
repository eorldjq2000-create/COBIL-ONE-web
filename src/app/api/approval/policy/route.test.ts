import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DEFAULT_APPROVAL_POLICY } from '@/types/approvalPolicy';
import { UpdateSettingSchema } from '@/server/operations/w4/schemas';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

const store: Record<string, any> = {};
const auditLogs: any[] = [];

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (colName: string) => ({
      doc: (docId: string) => {
        const docPath = `${colName}/${docId}`;
        return {
          collection: (subColName: string) => {
            const subColPath = `${docPath}/${subColName}`;
            if (subColName === 'System_Audit_Logs') {
              return {
                add: async (data: any) => {
                  auditLogs.push(data);
                  return { id: `AUDIT_${auditLogs.length}` };
                },
              };
            }
            return {
              doc: (subDocId: string) => {
                const fullPath = `${subColPath}/${subDocId}`;
                return {
                  get: async () => ({
                    exists: fullPath in store,
                    data: () => store[fullPath],
                  }),
                  set: async (data: any) => {
                    store[fullPath] = { ...(store[fullPath] || {}), ...data };
                  },
                };
              },
            };
          },
        };
      },
    }),
  }),
}));

import { GET, POST } from './route';

describe('v2 approval policy prerequisite', () => {
  it('accepts the company approval policy setting required by the management screen', () => {
    const result = UpdateSettingSchema.safeParse({
      setting_key: 'approval_policy',
      value: DEFAULT_APPROVAL_POLICY,
    });
    expect(result.success).toBe(true);
  });
});

describe('GET /api/approval/policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(store)) delete store[k];

    mocks.verifyUser.mockResolvedValue({
      uid: 'USR_01',
      userData: { company_code: 'COMP_A', role: 'member' },
    });
  });

  const createGetReq = () => new NextRequest('http://localhost:3000/api/approval/policy');

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: '인증에 실패했습니다.' });

    const res = await GET(createGetReq());
    expect(res.status).toBe(401);
  });

  it('BUG: GET company_code 누락 시 401 대신 400 반환 (route.ts 18행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_01', userData: {} });

    const res = await GET(createGetReq());
    expect(res.status).toBe(401);
  });

  it('정책 문서가 없을 때 기본 정책(DEFAULT_APPROVAL_POLICY)을 반환한다', async () => {
    const res = await GET(createGetReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.policy).toEqual(DEFAULT_APPROVAL_POLICY);
  });

  it('정책 문서가 존재할 때 기존 설정과 기본 설정을 병합하여 반환한다', async () => {
    store['Companies/COMP_A/Settings/approval_policy'] = {
      signPolicyMode: 'PARALLEL',
      thresholdAmount: 10000000,
    };

    const res = await GET(createGetReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.policy.signPolicyMode).toBe('PARALLEL');
    expect(json.policy.thresholdAmount).toBe(10000000);
    expect(json.policy.allowDrafterAutoStamp).toBe(DEFAULT_APPROVAL_POLICY.allowDrafterAutoStamp);
  });
});

describe('POST /api/approval/policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(store)) delete store[k];
    auditLogs.length = 0;

    mocks.verifyUser.mockResolvedValue({
      uid: 'USR_ADMIN_01',
      userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
    });
  });

  const createPostReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/approval/policy', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: '인증에 실패했습니다.' });

    const res = await POST(createPostReq({ signPolicyMode: 'SEQUENTIAL' }));
    expect(res.status).toBe(401);
  });

  it('BUG: POST company_code 누락 시 401 대신 400 반환 (route.ts 51행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_ADMIN_01', userData: { role: 'admin' } });

    const res = await POST(createPostReq({ signPolicyMode: 'SEQUENTIAL' }));
    expect(res.status).toBe(401);
  });

  it('관리자 권한 없는 일반 사원(role: member, rank: 사원)은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'USR_USER_01',
      userData: { company_code: 'COMP_A', role: 'member', rank: '사원' },
    });

    const res = await POST(createPostReq({ signPolicyMode: 'SEQUENTIAL' }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('관리자 권한이 없습니다');
    expect(Object.keys(store)).toHaveLength(0);
    expect(auditLogs).toHaveLength(0);
  });

  it('관리자(role: admin) 요청 시 정책을 저장하고 WORM SHA-256 감사 로그를 남긴다', async () => {
    const res = await POST(createPostReq({ signPolicyMode: 'SEQUENTIAL', thresholdAmount: 3000000 }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.policy.signPolicyMode).toBe('SEQUENTIAL');
    expect(json.policy.thresholdAmount).toBe(3000000);

    const savedPolicy = store['Companies/COMP_A/Settings/approval_policy'];
    expect(savedPolicy.signPolicyMode).toBe('SEQUENTIAL');
    expect(savedPolicy.thresholdAmount).toBe(3000000);

    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0].action).toBe('UPDATE_APPROVAL_POLICY');
    expect(auditLogs[0].worm_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(auditLogs[0].is_tamper_proof).toBe(true);
  });

  it('부장급 이상(rank: 부장, rankScore 70 >= 50)은 role이 member여도 200으로 정책 저장 가능', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'USR_DEPT_HEAD',
      userData: { company_code: 'COMP_A', role: 'member', rank: '부장', user_name: '김부장' },
    });

    const res = await POST(createPostReq({ signPolicyMode: 'PARALLEL' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(store['Companies/COMP_A/Settings/approval_policy'].signPolicyMode).toBe('PARALLEL');
    expect(auditLogs).toHaveLength(1);
  });
});
