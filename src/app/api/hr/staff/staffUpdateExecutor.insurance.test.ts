import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  emitInsuranceEvent: vi.fn().mockResolvedValue(undefined),
  logWORMEvent: vi.fn(),
  notifyMasterOfStaffChange: vi.fn(),
}));

vi.mock('@/services/hr/insurance/emitInsuranceEvent', () => ({ emitInsuranceEvent: mocks.emitInsuranceEvent }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('./staffChangeNotify', () => ({ notifyMasterOfStaffChange: mocks.notifyMasterOfStaffChange }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp'), delete: vi.fn(() => 'delete-field') },
}));

import { executeStaffUpdate } from './staffUpdateExecutor';

describe('executeStaffUpdate - 보험 이벤트 훅', () => {
  const company_code = 'COMP-A';
  const callerUid = 'caller-1';
  const targetUid = 'target-user-1';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setupExecutorDb(initialTargetData: any) {
    let currentData = { ...initialTargetData };
    const targetUserRef = {
      id: targetUid,
      get: vi.fn(async () => ({ exists: true, data: () => ({ ...currentData }), ref: targetUserRef })),
    };
    const targetUserDoc: any = { id: targetUid, ref: targetUserRef, data: () => ({ ...currentData }) };
    const batchMock = {
      update: vi.fn((_ref: any, updates: any) => { currentData = { ...currentData, ...updates }; }),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    const adminDb: any = {
      batch: vi.fn(() => batchMock),
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((docId: string) => {
              if (docId === targetUid) return targetUserRef;
              return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ branch_uid: 'br-hq' }) }) };
            }),
          };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })),
                where: vi.fn().mockReturnThis(),
                get: vi.fn().mockResolvedValue({ forEach: vi.fn() }),
              })),
            })),
          };
        }
        return {};
      }),
    };
    return { adminDb, targetUserDoc, batchMock };
  }

  it('퇴직자 전환 시 LOSE 이벤트가 발행된다', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({ company_code, user_name: '홍길동', work_type: '정규직', rank: '대리' });
    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { work_type: '퇴직자' }, updates: { work_type: '퇴직자' },
      prevWorkType: '정규직', isTransitioningToRestricted: true,
    });
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      adminDb,
      expect.objectContaining({ type: 'LOSE', cc: company_code, uid: targetUid, source: 'WORK_TYPE' })
    );
  });

  it('join_date 변경 시 ACQUIRE 이벤트가 발행된다', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({ company_code, user_name: '홍길동', work_type: '정규직', join_date: '2025-01-01' });
    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { join_date: '2026-03-01' }, updates: { join_date: '2026-03-01' },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      adminDb,
      expect.objectContaining({ type: 'ACQUIRE', cc: company_code, uid: targetUid, date: '2026-03-01', source: 'WORK_TYPE' })
    );
  });

  it('work_type 이 알바·프리랜서·퇴직자 전환 아닌 변경(예: 정규→계약)은 이벤트 0건', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({ company_code, user_name: '홍길동', work_type: '정규직' });
    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { work_type: '계약직' }, updates: { work_type: '계약직' },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });

  it('알바에서 정규직으로 전환 시 ACQUIRE 이벤트가 발행된다', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({ company_code, user_name: '알바생', work_type: '알바', join_date: '2026-01-15' });
    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { work_type: '정규직' }, updates: { work_type: '정규직' },
      prevWorkType: '알바', isTransitioningToRestricted: false,
    });
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      adminDb,
      expect.objectContaining({ type: 'ACQUIRE', cc: company_code, uid: targetUid, source: 'WORK_TYPE', workType: '정규직' })
    );
  });

  it('헬퍼가 throw 하는 상황(Firestore 오류)에서도 오류 전파 없이 정상 완료된다', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({ company_code, user_name: '홍길동', work_type: '정규직' });
    mocks.emitInsuranceEvent.mockRejectedValue(new Error('FIRESTORE_CRASH'));
    await expect(
      executeStaffUpdate({
        adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
        safeUpdates: { work_type: '퇴직자' }, updates: { work_type: '퇴직자' },
        prevWorkType: '정규직', isTransitioningToRestricted: true,
      })
    ).resolves.not.toThrow();
  });
});
