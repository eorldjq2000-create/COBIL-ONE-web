import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockUpdate: vi.fn(),
  mockSet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({
          exists: true,
          data: () => ({
            company_code: 'COMP_A',
            is_approved: false,
            rank: '사원',
            user_name: '직원1',
          }),
        })),
        update: mocks.mockUpdate,
        set: mocks.mockSet,
      })),
    })),
  }),
}));

import { POST as postApproveStaff } from '@/app/api/companies/approve-staff/route';
import { POST as postStaffUpdate } from '@/app/api/companies/staff-update/route';

describe('SEC-AUTH-2 authWiring.companies.test: Static file audit and dynamic access gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const targetRouteFiles = [
    'src/app/api/companies/approve-staff/route.ts',
    'src/app/api/companies/branches-collection/route.ts',
    'src/app/api/companies/branches/route.ts',
    'src/app/api/companies/delete/route.ts',
    'src/app/api/companies/staff-update/route.ts',
  ];

  it('verifies all 5 company routes import verifyUser and have 0 verify-firebase-token references', () => {
    for (const relPath of targetRouteFiles) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath)).toBe(true);

      const content = fs.readFileSync(fullPath, 'utf-8');
      expect(content).toContain('verifyUser');
      expect(content).not.toContain('verify-firebase-token');
      expect(content).not.toContain('verifyFirebaseIdToken');
    }
  });

  describe('companies/approve-staff route gate behavior', () => {
    it('returns 403 and performs 0 firestore writes when user is blocked', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({ targetUid: 'target_staff_1' }),
      });

      const res = await postApproveStaff(req);
      expect(res.status).toBe(403);
      expect(mocks.mockUpdate).not.toHaveBeenCalled();
    });

    it('returns 200 when authenticated user is allowed', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'master_1',
        userData: { company_code: 'COMP_A', role: 'master' },
        status: 200,
      });

      const req = new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({ targetUid: 'target_staff_1' }),
      });

      const res = await postApproveStaff(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(mocks.mockUpdate).toHaveBeenCalledTimes(1);
      expect(mocks.mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ is_approved: true }));
    });
  });

  describe('companies/staff-update route gate behavior', () => {
    it('returns 403 and performs 0 firestore writes when user is blocked', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'ACCOUNT_BLOCKED', status: 403 });

      const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
        method: 'POST',
        headers: { Authorization: 'Bearer blocked-token' },
        body: JSON.stringify({
          action: 'changeName',
          targetUid: 'target_staff_1',
          payload: { name: '새이름' },
        }),
      });

      const res = await postStaffUpdate(req);
      expect(res.status).toBe(403);
      expect(mocks.mockUpdate).not.toHaveBeenCalled();
    });

    it('returns 200 when authenticated user is allowed', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'master_1',
        userData: { company_code: 'COMP_A', role: 'master' },
        status: 200,
      });

      const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          action: 'changeName',
          targetUid: 'target_staff_1',
          payload: { name: '새이름' },
        }),
      });

      const res = await postStaffUpdate(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(mocks.mockUpdate).toHaveBeenCalledTimes(1);
      expect(mocks.mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ user_name: '새이름' }));
    });
  });
});
