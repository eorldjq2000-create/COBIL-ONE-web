import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleCreateWorkorder, handleBypassRoute } from './workorders';

describe('workorders scm-actions branch isolation (BR-D6)', () => {
  let writtenSets: Array<{ ref: any; data: any }>;
  let mockDb: any;
  let mockCompanyRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writtenSets = [];
  });

  const setupMockContext = ({
    userBranch,
    orderBranch,
    isSopApproved = true,
  }: {
    userBranch?: string;
    orderBranch?: string;
    isSopApproved?: boolean;
  }) => {
    const createDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      collection: vi.fn((sub: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`${path}/${sub}/${docId || 'auto-id'}`)),
      })),
      get: vi.fn(async () => {
        if (path.includes('SOP_Plans')) {
          return { exists: isSopApproved, data: () => ({ status: isSopApproved ? 'APPROVED' : 'PENDING' }) };
        }
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn(async (data: any) => {
        writtenSets.push({ ref: { path }, data });
      }),
    });

    mockCompanyRef = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => createDocRef(`Companies/COMP_A/${col}/${docId || 'auto-id'}`)),
      })),
    };

    mockDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: userBranch !== undefined,
                data: () => ({ branch_uid: userBranch }),
              }),
            })),
          };
        }
        return mockCompanyRef.collection(col);
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          set: vi.fn((ref: any, data: any) => {
            writtenSets.push({ ref, data });
          }),
        };
        return await cb(tx);
      }),
    };

    return {
      payload: {
        orderData: {
          title: '작업지시서 1',
          quantity: 10,
          ...(orderBranch ? { branch_uid: orderBranch } : {}),
        },
      },
      companyRef: mockCompanyRef,
      adminDb: mockDb,
      uid: 'u-1',
      company_code: 'COMP_A',
    };
  };

  it('(a) 작성자 branch_uid B1, 원천 지점 없음 → WorkOrders & AuditTrailLogs에 B1 기록', async () => {
    const ctx = setupMockContext({ userBranch: 'B1' });
    const res = await handleCreateWorkorder(ctx);
    const body = await res.json();
    expect(body.success).toBe(true);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet).toBeDefined();
    expect(woSet!.data.branch_uid).toBe('B1');
    const woKeys = Object.keys(woSet!.data);
    expect(woKeys[woKeys.length - 1]).toBe('branch_uid');

    expect(auditSet).toBeDefined();
    expect(auditSet!.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → WorkOrders & AuditTrailLogs에 HQ 기록', async () => {
    const ctx = setupMockContext({});
    const res = await handleCreateWorkorder(ctx);
    const body = await res.json();
    expect(body.success).toBe(true);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet!.data.branch_uid).toBe('HQ');
    expect(auditSet!.data.branch_uid).toBe('HQ');
  });

  it('(c) payload에 branch_uid가 있어도 원천/작성자 값 반영 & (d) 원천 있는 파생 → WorkOrders는 SRC_WO, 감사로그는 작성자 B1', async () => {
    const ctx = setupMockContext({ userBranch: 'B1', orderBranch: 'SRC_WO' });
    const res = await handleCreateWorkorder(ctx);
    const body = await res.json();
    expect(body.success).toBe(true);

    const woSet = writtenSets.find((s) => s.ref.path?.includes('WorkOrders'));
    const auditSet = writtenSets.find((s) => s.ref.path?.includes('AuditTrailLogs'));

    expect(woSet!.data.branch_uid).toBe('SRC_WO');
    expect(auditSet!.data.branch_uid).toBe('B1');
  });

  it('(f) S&OP 미승인 및 긴급 우회 미지정 시 거절 → 쓰기 0', async () => {
    const ctx = setupMockContext({ userBranch: 'B1', isSopApproved: false });
    const res = await handleCreateWorkorder(ctx);
    expect(res.status).toBe(400);

    expect(writtenSets.length).toBe(0);
  });
});
