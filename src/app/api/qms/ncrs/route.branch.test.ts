import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  qmsDenied: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));

import { PATCH } from './route';

describe('PATCH /api/qms/ncrs branch isolation (BR-D6)', () => {
  let writtenSets: Array<{ ref: any; data: any }>;
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.qmsDenied.mockResolvedValue(null);
    writtenSets = [];
  });

  const setupMockDb = ({
    ncrBranch,
    ncrStage = 'UNDER_REVIEW',
  }: {
    ncrBranch?: string;
    ncrStage?: string;
  }) => {
    const ncrData = {
      ncr_number: 'NCR-202610-001',
      stage: ncrStage,
      affected_qty: 10,
      disposed_qty_total: 0,
      item: { name: '불량 부품' },
      lot: { number: 'LOT-1' },
      ...(ncrBranch ? { branch_uid: ncrBranch } : {}),
    };

    const createDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      collection: vi.fn((sub: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`${path}/${sub}/${docId || 'auto-id'}`)),
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn(async () => ({ empty: true, docs: [] })),
          })),
        })),
      })),
    });

    const runTransaction = vi.fn(async (cb: any) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref.path?.includes('qms_ncrs/NCR_01')) {
            return { exists: true, data: () => ncrData };
          }
          return { empty: true, docs: [], exists: false, data: () => ({}) };
        }),
        set: vi.fn((ref: any, data: any) => {
          writtenSets.push({ ref, data });
        }),
        update: vi.fn(),
      };
      return await cb(tx);
    });

    mockDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`${col}/${docId || 'id'}`)),
      })),
      runTransaction,
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  };

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/qms/ncrs', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });

  const validPayload = {
    ncrId: 'NCR_01',
    disposition: {
      disposition_type: 'REWORK',
      rework_qty: 5,
      reason: '재가공 필요',
    },
  };

  it('(a) 작성자 branch_uid B1, NCR 지점 없음 → WorkOrders & AuditTrailLogs에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-b1',
      userData: { company_code: 'COMP_A', branch_uid: 'B1', user_name: '품질담당' },
    });
    setupMockDb({});

    const res = await PATCH(createReq(validPayload));
    expect(res.status).toBe(200);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet).toBeDefined();
    expect(woSet!.data.branch_uid).toBe('B1');
    const woKeys = Object.keys(woSet!.data);
    expect(woKeys[woKeys.length - 1]).toBe('branch_uid');

    expect(auditSet).toBeDefined();
    expect(auditSet!.data.branch_uid).toBe('B1');
    const auditKeys = Object.keys(auditSet!.data);
    expect(auditKeys[auditKeys.length - 1]).toBe('branch_uid');
  });

  it('(b) 작성자 지점 없음 → WorkOrders & AuditTrailLogs에 HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-nohq',
      userData: { company_code: 'COMP_A', user_name: '품질담당' },
    });
    setupMockDb({});

    const res = await PATCH(createReq(validPayload));
    expect(res.status).toBe(200);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet!.data.branch_uid).toBe('HQ');
    expect(auditSet!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload에 branch_uid가 있어도 무시되고 (d) 원천 있는 파생(NCR branch_uid) → SRC_NCR 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-b1',
      userData: { company_code: 'COMP_A', branch_uid: 'B1', user_name: '품질담당' },
    });
    setupMockDb({ ncrBranch: 'SRC_NCR' });

    const res = await PATCH(createReq({ ...validPayload, branch_uid: 'PAYLOAD_X' }));
    expect(res.status).toBe(200);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet!.data.branch_uid).toBe('SRC_NCR');
    expect(auditSet!.data.branch_uid).toBe('SRC_NCR');
  });

  it('(f) 이미 CLOSED된 NCR 거절 → 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-b1',
      userData: { company_code: 'COMP_A', branch_uid: 'B1' },
    });
    setupMockDb({ ncrStage: 'CLOSED' });

    const res = await PATCH(createReq(validPayload));
    expect(res.status).toBe(409);
    expect(writtenSets.length).toBe(0);
  });
});
