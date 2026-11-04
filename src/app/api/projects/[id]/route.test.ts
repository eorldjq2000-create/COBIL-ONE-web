import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, DELETE } from './route';

describe('Project Detail API (/api/projects/[id])', () => {
  let projectStore: Map<string, any>;
  let timesheetStore: any[];
  let auditLogsStore: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    projectStore = new Map();
    timesheetStore = [];
    auditLogsStore = [];

    projectStore.set('pj-100', {
      id: 'pj-100',
      project_code: 'PJ-0003',
      project_name: '스마트팩토리 구축',
      client_id: 'client-1',
      client_name: '삼성전자',
      start: '2026-10-01',
      end: '2026-12-31',
      budget: 120000000,
      order_ids: [],
      milestones: [
        { id: 'm1', name: '요구정의', target_date: '2026-10-15', completed: true },
        { id: 'm2', name: '개발', target_date: '2026-11-30', completed: false },
      ],
      status: 'IN_PROGRESS',
      branch_uid: 'HQ',
      created_by: 'user-1',
      created_at: '2026-10-01 09:00:00',
      updated_at: '2026-10-01 09:00:00',
      history: [],
    });

    timesheetStore.push({
      id: 'ts-1',
      project_id: 'pj-100',
      task_name: 'PLC 연동 개발',
      actual_hours: 80,
      hourly_rate: 50000,
    });

    const docMock = (id: string) => ({
      id,
      get: vi.fn(async () => {
        const d = projectStore.get(id);
        return { exists: !!d, id, data: () => d };
      }),
      update: vi.fn(async (u: any) => {
        const cur = projectStore.get(id) || {};
        projectStore.set(id, { ...cur, ...u });
      }),
    });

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
                if (sub === 'Projects') {
                  return { doc: vi.fn((id: string) => docMock(id)) };
                }
                if (sub === 'Timesheets') {
                  return {
                    where: vi.fn(() => ({
                      get: vi.fn(async () => ({
                        docs: timesheetStore.map((t) => ({ id: t.id, data: () => t })),
                      })),
                    })),
                  };
                }
                if (sub === 'JournalEntries' || sub === 'SalesOrders') {
                  return {
                    where: vi.fn(() => ({
                      get: vi.fn(async () => ({ docs: [] })),
                    })),
                  };
                }
                if (sub === 'AuditTrailLogs') {
                  return {
                    doc: vi.fn(() => ({
                      set: vi.fn(async (d: any) => { auditLogsStore.push(d); }),
                    })),
                  };
                }
                return { get: async () => ({ docs: [] }) };
              }),
            })),
          };
        }
        return {};
      }),
    });
  });

  it('GET /api/projects/[id]: 단일 프로젝트 상세 및 손익 계산 결과를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'COMP-1', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/projects/pj-100');
    const res = await GET(req, { params: Promise.resolve({ id: 'pj-100' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.project.project_name).toBe('스마트팩토리 구축');
    expect(body.profitability.labor_cost).toBe(4000000); // 80 * 50,000
    expect(body.deadlines).toBeDefined();
    expect(body.timesheets).toHaveLength(1);
  });

  it('GET /api/projects/[id]: 존재하지 않는 프로젝트 조회 시 404 또는 500 오류 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'COMP-1', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/projects/pj-999');
    const res = await GET(req, { params: Promise.resolve({ id: 'pj-999' }) });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('DELETE /api/projects/[id]: 프로젝트를 CANCELLED 상태로 전환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'COMP-1', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/projects/pj-100', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ id: 'pj-100' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.project.status).toBe('CANCELLED');
  });
});
