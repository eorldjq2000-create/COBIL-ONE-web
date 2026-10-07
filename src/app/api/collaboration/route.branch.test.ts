import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/collaboration branch isolation (BR-D6)', () => {
  let writtenSets: Array<{ ref: any; data: any }>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = [];
  });

  const setupMockDb = () => {
    const userDocs: Record<string, any> = {
      'emp-1': { exists: true, data: () => ({ company_code: 'COMP-A' }) },
      'succ-1': { exists: true, data: () => ({ company_code: 'COMP-A' }) },
    };

    const createDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      set: vi.fn(async (data: any) => {
        writtenSets.push({ ref: { path }, data });
      }),
      collection: vi.fn((sub: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`${path}/${sub}/${docId || 'auto-id'}`)),
        where: vi.fn(() => ({
          get: vi.fn(async () => ({ docs: [], size: 0 })),
        })),
      })),
    });

    mockDb = {
      collection: vi.fn((c: string) => {
        if (c === 'Users') {
          return {
            doc: vi.fn((id: string) => ({
              get: vi.fn().mockResolvedValue(userDocs[id] || { exists: false }),
            })),
          };
        }
        return {
          doc: vi.fn((docId?: string) => createDocRef(`Companies/COMP-A/${docId || 'id'}`)),
        };
      }),
      batch: vi.fn(() => ({
        update: vi.fn(),
        commit: vi.fn().mockResolvedValue(undefined),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  };

  const makeReq = (payload: any) =>
    new NextRequest('http://localhost:3000/api/collaboration', {
      method: 'POST',
      body: JSON.stringify({ action: 'APPROVE_RESIGNATION_AUTO_MIGRATION', payload }),
    });

  const validPayload = {
    resignationData: { employee_id: 'emp-1', successor_id: 'succ-1' },
  };

  it('(a) 작성자 branch_uid B1 → AuditTrailLogs.branch_uid B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'ceo-1',
      userData: { company_code: 'COMP-A', role: 'master', rank: '대표', branch_uid: 'B1' },
    });
    setupMockDb();

    const res = await POST(makeReq(validPayload));
    expect(res.status).toBe(200);

    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));
    expect(auditSet).toBeDefined();
    expect(auditSet!.data.branch_uid).toBe('B1');
    const keys = Object.keys(auditSet!.data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(b) 작성자 지점 없음 → AuditTrailLogs.branch_uid HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'ceo-1',
      userData: { company_code: 'COMP-A', role: 'master', rank: '대표' },
    });
    setupMockDb();

    const res = await POST(makeReq(validPayload));
    expect(res.status).toBe(200);

    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));
    expect(auditSet!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload에 branch_uid가 있어도 무시되고 작성자 지점 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'ceo-1',
      userData: { company_code: 'COMP-A', role: 'master', rank: '대표', branch_uid: 'B1' },
    });
    setupMockDb();

    const res = await POST(makeReq({ ...validPayload, branch_uid: 'PAYLOAD_X' }));
    expect(res.status).toBe(200);

    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));
    expect(auditSet!.data.branch_uid).toBe('B1');
  });

  it('(f) 대표 아닌 일반 사원 거절 → 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: { company_code: 'COMP-A', role: 'staff', rank: '사원', branch_uid: 'B1' },
    });
    setupMockDb();

    const res = await POST(makeReq(validPayload));
    expect(res.status).toBe(403);

    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));
    expect(auditSet).toBeUndefined();
  });
});
