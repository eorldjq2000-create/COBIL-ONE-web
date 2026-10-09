import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as listGet, POST as createPost } from './route';
import { GET as detailGet, PATCH as updatePatch, DELETE as deleteArchive } from './[id]/route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));

let activeServerPermissions: Record<string, boolean> = {};
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(async (_uid: string, _cc: string, moduleKey: string) => {
    return activeServerPermissions[moduleKey] === true;
  }),
  checkViewPermission: vi.fn(async (_uid: string, _cc: string, key: string) => {
    return activeServerPermissions[key] === true;
  }),
}));

describe('EDI Partners Isolation & Permissions Matrix (§8-7, §8-8)', () => {
  let writeCalls = 0;
  let secretsReadCalls = 0;
  let companyData: Record<string, any> = {};
  let partnerData: Record<string, Record<string, any>> = {};

  const makeMockDb = () => ({
    collection: vi.fn((coll: string) => {
      if (coll === 'Companies') {
        return {
          doc: vi.fn((cc: string) => ({
            collection: vi.fn((sub: string) => {
              if (sub === 'Secrets') secretsReadCalls++;
              return {
                doc: vi.fn((id: string) => ({
                  path: `Companies/${cc}/${sub}/${id}`,
                  get: vi.fn(async () => {
                    if (sub === 'Secrets') secretsReadCalls++;
                    const doc = partnerData[cc]?.[id];
                    return { exists: !!doc, data: () => doc };
                  }),
                })),
                where: vi.fn(() => ({
                  where: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      get: vi.fn(async () => ({ docs: [], empty: true })),
                    })),
                  })),
                  limit: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      docs: Object.entries(partnerData[cc] || {}).map(([id, d]) => ({ id, data: () => d })),
                    })),
                  })),
                })),
              };
            }),
            get: vi.fn(async () => ({
              exists: true,
              data: () => companyData[cc] || {},
            })),
          })),
        };
      }
      return {};
    }),
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref.path?.includes('Secrets')) secretsReadCalls++;
          const parts = ref.path?.split('/') || [];
          const cc = parts[1];
          const sub = parts[2];
          const id = parts[3];
          if (sub === 'Clients') return { exists: true, data: () => ({ name: 'Client A' }) };
          const doc = partnerData[cc]?.[id];
          return { exists: !!doc, data: () => doc };
        }),
        set: vi.fn(() => { writeCalls++; }),
        update: vi.fn(() => { writeCalls++; }),
        delete: vi.fn(() => { writeCalls++; }),
      };
      return cb(tx);
    }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    activeServerPermissions = {};
    writeCalls = 0;
    secretsReadCalls = 0;
    companyData = {
      COMP_A: { branch_isolation: true },
      COMP_B: { branch_isolation: true },
    };
    partnerData = {
      COMP_B: {
        part_B: { id: 'part_B', client_id: 'cB', branch_uid: 'BRANCH_B', status: 'SETUP', rev: 1, archived_at: null },
      },
      COMP_A: {
        part_A_branchB: { id: 'part_A_branchB', client_id: 'cA', branch_uid: 'BRANCH_B', status: 'SETUP', rev: 1, archived_at: null },
        part_A_myBranch: { id: 'part_A_myBranch', client_id: 'cA', branch_uid: 'BRANCH_A', status: 'SETUP', rev: 1, archived_at: null },
      },
    };
    (fbAdmin.getAdminDb as any).mockReturnValue(makeMockDb());
  });

  it('§8-7 Company Isolation: cross-company partner access returns 404 with 0 writes', async () => {
    const userA = { uid: 'uA', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
    (authLib.verifyUser as any).mockResolvedValue(userA);
    const params = { id: 'part_B' }; // Belongs to COMP_B

    expect((await detailGet(new NextRequest('http://localhost/api/scm/edi/partners/part_B'), { params })).status).toBe(404);
    expect((await updatePatch(
      new NextRequest('http://localhost/api/scm/edi/partners/part_B', { method: 'PATCH', body: JSON.stringify({ rev: 1 }) }),
      { params }
    )).status).toBe(404);
    expect((await deleteArchive(
      new NextRequest('http://localhost/api/scm/edi/partners/part_B', { method: 'DELETE', body: JSON.stringify({ rev: 1 }) }),
      { params }
    )).status).toBe(404);

    expect(writeCalls).toBe(0);
    expect(secretsReadCalls).toBe(0);
  });

  it('§8-8 Permission Matrix: viewer rejected everywhere with 0 writes', async () => {
    const viewer = { uid: 'uV', userData: { company_code: 'COMP_A', role: 'viewer', custom_permissions: { canViewSales: true, canWriteSales: true } }, status: 200 };
    (authLib.verifyUser as any).mockResolvedValue(viewer);
    const params = { id: 'part_A_myBranch' };

    expect((await createPost(new NextRequest('http://localhost/api/scm/edi/partners', { method: 'POST', headers: { 'Idempotency-Key': 'k' }, body: '{}' }))).status).toBe(403);
    expect((await listGet(new NextRequest('http://localhost/api/scm/edi/partners'))).status).toBe(403);
    expect((await detailGet(new NextRequest('http://localhost/api/scm/edi/partners/part_A_myBranch'), { params })).status).toBe(403);
    expect((await updatePatch(new NextRequest('http://localhost/api/scm/edi/partners/part_A_myBranch', { method: 'PATCH', body: '{}' }), { params })).status).toBe(403);
    expect((await deleteArchive(new NextRequest('http://localhost/api/scm/edi/partners/part_A_myBranch', { method: 'DELETE', body: '{}' }), { params })).status).toBe(403);
    expect(writeCalls).toBe(0);
  });

  it('§8-8 Permission Matrix: canViewSales has GET only, canWriteSales/canManageWarehouse lack settings', async () => {
    activeServerPermissions = { canViewSales: true };
    const viewOnly = { uid: 'uVO', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BRANCH_A', custom_permissions: { canViewSales: true } }, status: 200 };
    (authLib.verifyUser as any).mockResolvedValue(viewOnly);
    const params = { id: 'part_A_myBranch' };

    expect((await listGet(new NextRequest('http://localhost/api/scm/edi/partners'))).status).toBe(200);
    expect((await createPost(new NextRequest('http://localhost/api/scm/edi/partners', { method: 'POST', headers: { 'Idempotency-Key': 'k' }, body: '{}' }))).status).toBe(403);
    expect((await updatePatch(new NextRequest('http://localhost/api/scm/edi/partners/p', { method: 'PATCH', body: JSON.stringify({ rev: 1 }) }), { params })).status).toBe(403);
    expect((await deleteArchive(new NextRequest('http://localhost/api/scm/edi/partners/p', { method: 'DELETE', body: JSON.stringify({ rev: 1 }) }), { params })).status).toBe(403);
    expect(writeCalls).toBe(0);

    for (const perm of ['canWriteSales', 'canManageWarehouse']) {
      activeServerPermissions = { [perm]: true };
      const staffUser = { uid: 'uS', userData: { company_code: 'COMP_A', role: 'staff', branch_uid: 'BRANCH_A', custom_permissions: { [perm]: true } }, status: 200 };
      (authLib.verifyUser as any).mockResolvedValue(staffUser);
      expect((await createPost(new NextRequest('http://localhost/api/scm/edi/partners', { method: 'POST', headers: { 'Idempotency-Key': 'k' }, body: '{}' }))).status).toBe(403);
      expect((await updatePatch(new NextRequest('http://localhost/api/scm/edi/partners/p', { method: 'PATCH', body: JSON.stringify({ rev: 1 }) }), { params })).status).toBe(403);
      expect((await deleteArchive(new NextRequest('http://localhost/api/scm/edi/partners/p', { method: 'DELETE', body: JSON.stringify({ rev: 1 }) }), { params })).status).toBe(403);
    }
  });

  it('§8-8 Branch Isolation: Branch A user accessing Branch B partner gets 404 across all routes with 0 writes', async () => {
    activeServerPermissions = { canViewSales: true, canWriteSales: true };
    const userA = {
      uid: 'uA',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '사원', branch_uid: 'BRANCH_A', custom_permissions: { canViewSales: true, canWriteSales: true } },
      status: 200,
    };
    (authLib.verifyUser as any).mockResolvedValue(userA);
    const params = { id: 'part_A_branchB' };

    const routes = [
      { name: 'GET', fn: () => detailGet(new NextRequest('http://localhost/api/scm/edi/partners/part_A_branchB'), { params }) },
      { name: 'PATCH', fn: () => updatePatch(new NextRequest('http://localhost/api/scm/edi/partners/part_A_branchB', { method: 'PATCH', body: JSON.stringify({ rev: 1 }) }), { params }) },
      { name: 'DELETE', fn: () => deleteArchive(new NextRequest('http://localhost/api/scm/edi/partners/part_A_branchB', { method: 'DELETE', body: JSON.stringify({ rev: 1 }) }), { params }) },
    ];

    for (const r of routes) {
      const res = await r.fn();
      expect(res.status).toBe(404);
    }
    expect(writeCalls).toBe(0);
    expect(secretsReadCalls).toBe(0);
  });
});
