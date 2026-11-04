import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, POST } from './route';

describe('Projects API (/api/projects)', () => {
  let projectsStore: Map<string, any>;
  let auditLogsStore: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    projectsStore = new Map();
    auditLogsStore = [];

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
      set: vi.fn(async (d: any) => { projectsStore.set(id, { id, ...d }); }),
      update: vi.fn(async (u: any) => {
        const cur = projectsStore.get(id) || {};
        projectsStore.set(id, { ...cur, ...u });
      }),
    });

    const projectsCollectionMock = {
      doc: vi.fn((id?: string) => docMock(id || `pj-auto-${Date.now()}`)),
      orderBy: vi.fn(() => ({
        limit: vi.fn(() => ({
          get: vi.fn(async () => ({
            empty: projectsStore.size === 0,
            docs: Array.from(projectsStore.values()).map((p) => ({ data: () => p })),
          })),
        })),
      })),
      count: vi.fn(() => ({
        get: vi.fn(async () => ({ data: () => ({ count: projectsStore.size }) })),
      })),
      get: vi.fn(async () => ({
        docs: Array.from(projectsStore.entries()).map(([id, d]) => ({ id, data: () => d })),
      })),
      where: vi.fn((field: string, op: string, val: any) => ({
        where: vi.fn(),
        get: vi.fn(async () => {
          let list = Array.from(projectsStore.values());
          if (field === 'status') list = list.filter((p) => p.status === val);
          return { docs: list.map((d) => ({ id: d.id, data: () => d })) };
        }),
      })),
    };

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
                if (sub === 'Projects') return projectsCollectionMock;
                if (sub === 'AuditTrailLogs') return auditTrailColMock;
                return { get: async () => ({ docs: [] }) };
              }),
            })),
          };
        }
        return { doc: vi.fn(() => ({ get: async () => ({ exists: false }) })) };
      }),
    });
  });

  it('GET /api/projects: 미인증 시 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost/api/projects'));
    expect(res.status).toBe(401);
  });

  it('GET /api/projects: 프로젝트 목록을 정상 조회한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'TEST_CORP', role: 'staff', rank: '과장' },
    });
    const res = await GET(new NextRequest('http://localhost/api/projects'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.projects).toHaveLength(1);
    expect(body.projects[0].project_name).toBe('스마트팩토리 1차');
  });

  it('POST /api/projects: 새 프로젝트를 생성한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { uid: 'user-1', company_code: 'TEST_CORP', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        action: 'CREATE_PROJECT',
        project_name: '신규 관제 시스템 구축',
        client_id: 'c-2',
        client_name: '고객사B',
        start: '2026-11-05',
        end: '2027-02-28',
        budget: 50000000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.project.project_name).toBe('신규 관제 시스템 구축');
    expect(body.project.status).toBe('PLANNING');
    expect(auditLogsStore.length).toBeGreaterThan(0);
  });
});
