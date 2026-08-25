import { describe, it, expect, vi, beforeEach } from 'vitest';
import { executeWormRollback } from './wormRollbackEngine';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('wormRollbackEngine - Audit-based Rollback & Undo', () => {
  let mockAdminDb: any;
  let mockAuditDoc: any;
  let mockTargetDocRef: any;
  let mockAuditLogsRef: any;
  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockAuditDoc = {
      id: 'AUDIT-EVENT-001',
      data: () => ({
        target_path: 'Companies/COMP-001/SalesOpportunities/OPP-123',
        before_state: {
          opportunity_name: '2026 설비 납품 건',
          stage: 'QUALIFIED',
          win_probability: 40,
        },
        after_state: {
          opportunity_name: '2026 설비 납품 건',
          stage: 'LOST',
          win_probability: 0,
        },
      }),
    };

    mockTargetDocRef = {
      id: 'OPP-123',
    };

    mockAuditLogsRef = {
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({
        empty: false,
        docs: [mockAuditDoc],
      }),
      doc: vi.fn().mockReturnValue({ id: 'AUDIT-NEW-RB' }),
    };

    mockTx = {
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ stage: 'LOST' }) }),
      set: vi.fn(),
    };

    mockAdminDb = {
      doc: vi.fn().mockReturnValue(mockTargetDocRef),
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(mockAuditLogsRef),
        }),
      }),
      runTransaction: vi.fn().mockImplementation(async (cb: any) => cb(mockTx)),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('WORM 감사로그의 before_state를 기반으로 직전 상태를 정상 복원한다', async () => {
    const res = await executeWormRollback({
      company_code: 'COMP-001',
      docPath: 'Companies/COMP-001/SalesOpportunities/OPP-123',
      operatorUid: 'USER-ADMIN',
      operatorName: '최고관리자',
      reason: '담당자 오조작으로 인한 영업기회 실수 종료 복원',
    });

    expect(res.success).toBe(true);
    expect(res.restoredData.stage).toBe('QUALIFIED');
    expect(mockTx.set).toHaveBeenCalledTimes(2); // 1. 대상 문서 복원, 2. 롤백 실행 감사로그 기록
  });

  it('감사로그 이력이 없을 경우 에러를 던진다', async () => {
    mockAuditLogsRef.get.mockResolvedValue({ empty: true, docs: [] });

    await expect(
      executeWormRollback({
        company_code: 'COMP-001',
        docPath: 'Companies/COMP-001/Items/ITEM-999',
        operatorUid: 'USER-ADMIN',
        operatorName: '최고관리자',
        reason: '테스트',
      })
    ).rejects.toThrow('이전 WORM 감사 이력이 존재하지 않아');
  });
});
