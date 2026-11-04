import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => ({
  ...(await importOriginal<any>()),
  assertMonthOpen: mocks.assertMonthOpen,
}));

import { POST } from './route';

describe('Projects Actions API (/api/projects)', () => {
  let projectsStore: Map<string, any>;
  let auditLogsStore: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    projectsStore = new Map();
    auditLogsStore = [];
    mocks.assertMonthOpen.mockResolvedValue(undefined);

    projectsStore.set('pj-1', {
      id: 'pj-1',
      project_code: 'PJ-0001',
      project_name: '스마트팩토리 1차',
      client_id: 'client-1',
      client_name: '고객사A',
      start: '2026-11-01',
      end: '2026-12-31',
      budget: 100000000,
      order_ids: [],
      milestones: [{ id: 'm1', name: '착수', target_date: '2026-11-10', completed: false }],
      status: 'PLANNING',
      branch_uid: 'HQ',
      created_by: 'user-1',
      created_at: '2026-11-01 09:00:00',
      updated_at: '2026-11-01 09:00:00',
      history: [],
    });

    const docMock = (id: string) => ({
      id,
      get: vi.fn(async () => {
        const d = projectsStore.get(id);
        return { exists: !!d, id, data: () => d };
      }),
      update: vi.fn(async (u: any) => {
        const cur = projectsStore.get(id) || {};
        projectsStore.set(id, { ...cur, ...u });
      }),
    });

    const auditTrailColMock = {
      doc: vi.fn(() => ({
        set: vi.fn(async (d: any) => { auditLogsStore.push(d); }),
      })),
    };

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn(async (fn: any) => fn({
        get: async (ref: any) => ref.get(),
        update: (ref: any, u: any) => ref.update(u),
        set: (ref: any, d: any) => ref.set(d),
      })),
      collection: vi.fn((c: string) => {
        if (c === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: false }) })),
              collection: vi.fn((sub: string) => {
                if (sub === 'Projects') return { doc: vi.fn((id: string) => docMock(id)) };
                if (sub === 'AuditTrailLogs') return auditTrailColMock;
                return { get: async () => ({ docs: [] }) };
              }),
            })),
          };
        }
        return {};
      }),
    });
  });

  it('POST /api/projects: 상태 전이 (PLANNING -> IN_PROGRESS)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'TEST_CORP', role: 'staff', rank: '팀장' },
    });

    const req = new NextRequest('http://localhost/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        action: 'TRANSITION_STATUS',
        project_id: 'pj-1',
        target_status: 'IN_PROGRESS',
        note: '착수 회의 완료',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.project.status).toBe('IN_PROGRESS');
  });

  it('POST /api/projects: 회계 마감된 월에 COMPLETED 전이 시 409 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'TEST_CORP', role: 'admin' },
    });
    projectsStore.get('pj-1').status = 'IN_PROGRESS';
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-11'));

    const req = new NextRequest('http://localhost/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        action: 'TRANSITION_STATUS',
        project_id: 'pj-1',
        target_status: 'COMPLETED',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('마감된 달');
  });

  it('POST /api/projects: 마일스톤 완료 상태를 변경한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'TEST_CORP', role: 'staff', rank: '팀장' },
    });

    const req = new NextRequest('http://localhost/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        action: 'UPDATE_MILESTONE',
        project_id: 'pj-1',
        milestone_id: 'm1',
        completed: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.project.milestones[0].completed).toBe(true);
  });
});
