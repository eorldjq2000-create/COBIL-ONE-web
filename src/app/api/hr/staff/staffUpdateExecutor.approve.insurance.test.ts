import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as insuranceModule from '@/services/hr/insurance/emitInsuranceEvent';

const mocks = vi.hoisted(() => ({
  logWORMEvent: vi.fn(),
  notifyMasterOfStaffChange: vi.fn(),
}));

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('./staffChangeNotify', () => ({ notifyMasterOfStaffChange: mocks.notifyMasterOfStaffChange }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    delete: vi.fn(() => 'delete-field'),
  },
}));

import { executeStaffUpdate } from './staffUpdateExecutor';

describe('executeStaffUpdate - 직원 승인 시 4대보험 취득 이벤트 테스트', () => {
  const company_code = 'COMP-A';
  const callerUid = 'caller-admin-1';
  const targetUid = 'target-staff-1';
  let createdInsuranceEvents: Record<string, any> = {};
  const emitInsuranceSpy = vi.spyOn(insuranceModule, 'emitInsuranceEvent');

  beforeEach(() => {
    vi.clearAllMocks();
    createdInsuranceEvents = {};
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
              collection: vi.fn((subCol: string) => {
                if (subCol === 'InsuranceEvents') {
                  return {
                    doc: vi.fn((docId: string) => ({
                      id: docId,
                      create: vi.fn(async (data: any) => {
                        createdInsuranceEvents[docId] = data;
                      }),
                    })),
                  };
                }
                return {
                  doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue(undefined) })),
                  where: vi.fn().mockReturnThis(),
                  get: vi.fn().mockResolvedValue({ forEach: vi.fn() }),
                };
              }),
            })),
          };
        }
        return {};
      }),
    };
    return { adminDb, targetUserDoc, batchMock, getCurrentData: () => currentData };
  }

  it('false→true 승인 시 ACQUIRE 이벤트 1회 발행 (date=join_date, source APPROVE_STAFF)', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({
      company_code, user_name: '홍길동', work_type: '정규직', is_approved: false, join_date: '2026-03-01',
    });

    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { is_approved: true }, updates: { is_approved: true },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });

    expect(emitInsuranceSpy).toHaveBeenCalledTimes(1);
    expect(emitInsuranceSpy).toHaveBeenCalledWith(
      adminDb,
      expect.objectContaining({
        type: 'ACQUIRE', cc: company_code, uid: targetUid,
        date: '2026-03-01', workType: '정규직', source: 'APPROVE_STAFF',
      })
    );
    expect(Object.keys(createdInsuranceEvents).length).toBe(1);
  });

  it('true→false 승인 취소 시 이벤트 0회 발행', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({
      company_code, user_name: '홍길동', work_type: '정규직', is_approved: true, join_date: '2026-03-01',
    });

    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { is_approved: false }, updates: { is_approved: false },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });

    expect(emitInsuranceSpy).not.toHaveBeenCalled();
    expect(Object.keys(createdInsuranceEvents).length).toBe(0);
  });

  it('is_approved 변경 없는 업데이트(rank 만)는 이벤트 0회 발행', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({
      company_code, user_name: '홍길동', work_type: '정규직', is_approved: true, rank: '사원', join_date: '2026-03-01',
    });

    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { rank: '대리' }, updates: { rank: '대리' },
      prevWorkType: '정규직', isTransitioningToRestricted: false,
    });

    expect(emitInsuranceSpy).not.toHaveBeenCalled();
    expect(Object.keys(createdInsuranceEvents).length).toBe(0);
  });

  it('work_type 알바 승인 시 이벤트 0회 발행 (헬퍼 규칙)', async () => {
    const { adminDb, targetUserDoc } = setupExecutorDb({
      company_code, user_name: '알바생', work_type: '알바', is_approved: false, join_date: '2026-03-01',
    });

    await executeStaffUpdate({
      adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
      safeUpdates: { is_approved: true }, updates: { is_approved: true },
      prevWorkType: '알바', isTransitioningToRestricted: false,
    });

    expect(emitInsuranceSpy).toHaveBeenCalledTimes(1);
    expect(Object.keys(createdInsuranceEvents).length).toBe(0);
  });

  it('헬퍼가 throw 하는 상황에서도 Users 쓰기가 정상 완료되고 오류가 전파되지 않는다', async () => {
    const { adminDb, targetUserDoc, batchMock, getCurrentData } = setupExecutorDb({
      company_code, user_name: '홍길동', work_type: '정규직', is_approved: false, join_date: '2026-03-01',
    });

    emitInsuranceSpy.mockRejectedValueOnce(new Error('FIRESTORE_CRASH'));

    await expect(
      executeStaffUpdate({
        adminDb, company_code, uid: callerUid, targetUid, targetUserDoc,
        safeUpdates: { is_approved: true }, updates: { is_approved: true },
        prevWorkType: '정규직', isTransitioningToRestricted: false,
      })
    ).resolves.not.toThrow();

    expect(batchMock.commit).toHaveBeenCalledTimes(1);
    expect(getCurrentData().is_approved).toBe(true);
  });
});
