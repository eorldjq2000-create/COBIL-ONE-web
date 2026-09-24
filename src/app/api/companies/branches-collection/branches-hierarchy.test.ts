import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getBranches, POST as createBranch } from './route';

const mockBranchesData = [
  { id: 'BR-HQ', name: '서울 본사', tier: 'HEADQUARTERS', managed_branch_ids: ['BR-HUB1', 'BR-HUB2', 'BR-AG1', 'BR-AG2'] },
  { id: 'BR-HUB1', name: '경인지역 중계센터', tier: 'HUB_CENTER', managed_branch_ids: ['BR-AG1'], parent_hub_id: 'BR-HQ' },
  { id: 'BR-AG1', name: '부천대리점', tier: 'AGENCY_BRANCH', parent_hub_id: 'BR-HUB1' },
  { id: 'BR-AG2', name: '수원대리점', tier: 'AGENCY_BRANCH', parent_hub_id: 'BR-HUB2' },
];

let currentUserData: any = {};

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => ({
    uid: 'test-user-uid',
    userData: currentUserData,
    status: 200,
  })),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => currentUserData,
            })),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            get: vi.fn(async () => ({
              docs: mockBranchesData.map(b => ({
                id: b.id,
                data: () => b,
              })),
            })),
            doc: vi.fn(() => ({
              id: 'BR-NEW',
              set: vi.fn(async () => Promise.resolve()),
            })),
          })),
        })),
      };
    }),
  })),
}));

describe('Epic 4: Branches 3-Tier Hierarchy & RBAC Scope', () => {
  it('1. 본사(HQ) 권한 사용자는 전체 지점(HQ, HUB, AGENCY) 목록을 모두 조회할 수 있어야 한다', async () => {
    currentUserData = {
      company_code: 'COMP-TEST',
      role: 'master',
      branch: '서울 본사',
    };

    const req = new NextRequest('http://localhost/api/companies/branches-collection', {
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await getBranches(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.scope).toBe('ALL_HQ');
    expect(data.branches.length).toBe(4);
  });

  it('2. 중계센터(HUB) 소속 사용자는 자신의 HUB 및 관할 하위 대리점만 조회할 수 있어야 한다', async () => {
    currentUserData = {
      company_code: 'COMP-TEST',
      role: 'staff',
      branch: '경인지역 중계센터',
    };

    const req = new NextRequest('http://localhost/api/companies/branches-collection', {
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await getBranches(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.scope).toBe('HUB_SCOPED');
    expect(data.branches.length).toBe(2); // HUB1 + AG1
    expect(data.branches.map((b: any) => b.id)).toEqual(['BR-HUB1', 'BR-AG1']);
  });

  it('3. 대리점(AGENCY) 소속 사용자는 오직 본인 소속 대리점 1곳만 조회할 수 있어야 한다', async () => {
    currentUserData = {
      company_code: 'COMP-TEST',
      role: 'staff',
      branch: '수원대리점',
    };

    const req = new NextRequest('http://localhost/api/companies/branches-collection', {
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await getBranches(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.scope).toBe('AGENCY_SELF_ONLY');
    expect(data.branches.length).toBe(1);
    expect(data.branches[0].id).toBe('BR-AG2');
  });

  it('4. 지점 관리 권한을 가진 사용자는 신규 대리점을 생성할 수 있어야 한다', async () => {
    currentUserData = {
      company_code: 'COMP-TEST',
      role: 'master',
      custom_permissions: { canManageBranches: true },
    };

    const req = new NextRequest('http://localhost/api/companies/branches-collection', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({
        name: '안산대리점',
        tier: 'AGENCY_BRANCH',
        parent_hub_id: 'BR-HUB1',
      }),
    });

    const res = await createBranch(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.branch.name).toBe('안산대리점');
    expect(data.branch.tier).toBe('AGENCY_BRANCH');
    expect(data.branch.parent_hub_id).toBe('BR-HUB1');
  });
});
