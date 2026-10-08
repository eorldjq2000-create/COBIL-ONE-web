import { describe, it, expect, vi } from 'vitest';
import { handleAcceptTransfer, StaffTransferContext } from './transferHandlers';

describe('transfer handleAcceptTransfer fail-closed (H1C)', () => {
  const CC = 'COMP_TEST';
  const MGR_UID = 'MGR_1';
  const STAFF_UID = 'STAFF_1';
  const TRANSFER_ID = 'T_1';

  const createHarness = (options: {
    branchIsolation: boolean;
    rejectBranchGet?: boolean;
    activeBranch?: { name: string; status: string; is_hq?: boolean };
  }) => {
    const batchUpdates: any[] = [];
    const batchCommit = vi.fn(async () => {});
    const batchUpdate = vi.fn((ref: any, data: any) => {
      batchUpdates.push({ ref, data });
    });

    const companyDocGet = vi.fn(async () => ({
      exists: true,
      data: () => ({ branch_isolation: options.branchIsolation }),
    }));

    const branchDocGet = vi.fn(async () => {
      if (options.rejectBranchGet) {
        throw new Error('Firestore branch read error');
      }
      if (options.activeBranch) {
        return {
          exists: true,
          data: () => options.activeBranch,
        };
      }
      return { exists: false, data: () => null };
    });

    const transferDocGet = vi.fn(async () => ({
      exists: true,
      data: () => ({
        status: 'PENDING',
        staff_uid: STAFF_UID,
        to_branch_uid: 'B_TARGET',
        to_branch: '대상지점명',
      }),
    }));

    const staffDocGet = vi.fn(async () => ({
      exists: true,
      data: () => ({
        company_code: CC,
        rank: '사원',
      }),
    }));

    const db: any = {
      batch: vi.fn(() => ({
        update: batchUpdate,
        commit: batchCommit,
      })),
      collection: (col: string) => {
        if (col === 'Companies') {
          return {
            doc: (cid: string) => {
              if (cid === CC) {
                return {
                  get: companyDocGet,
                  collection: (subCol: string) => {
                    if (subCol === 'BranchTransfers') {
                      return {
                        doc: (tid: string) => ({
                          id: tid,
                          get: transferDocGet,
                        }),
                      };
                    }
                    if (subCol === 'Branches') {
                      return {
                        doc: (bid: string) => ({
                          id: bid,
                          get: branchDocGet,
                        }),
                        where: () => ({
                          get: async () => ({ docs: [], empty: true }),
                        }),
                      };
                    }
                    return {};
                  },
                };
              }
              return { get: vi.fn(async () => ({ exists: false })) };
            },
          };
        }
        if (col === 'Users') {
          return {
            doc: (uid: string) => ({
              id: uid,
              get: staffDocGet,
            }),
          };
        }
        return {};
      },
    };

    const ctx: StaffTransferContext = {
      db,
      myCompany: CC,
      myUid: MGR_UID,
      myData: { rank: '지점장' },
      myWeight: 80,
      isMaster: true,
      isDirectorOrAbove: false,
      isManagerOrAbove: true,
      targetUid: STAFF_UID,
      targetRef: null,
      targetData: null,
      targetWeight: 10,
      payload: { transferId: TRANSFER_ID, staffUid: STAFF_UID },
    };

    return { ctx, db, batchUpdate, batchCommit, companyDocGet, branchDocGet };
  };

  it('resolveBranchRef 예외 + 스위치 on → 409 BRANCH_CHANGED 그리고 batch.update·commit 0회', async () => {
    const { ctx, batchUpdate, batchCommit, companyDocGet } = createHarness({
      branchIsolation: true,
      rejectBranchGet: true,
    });

    const res = await handleAcceptTransfer(ctx);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toEqual({
      error: '대상 지점을 확인하지 못했습니다. 잠시 후 다시 시도하세요.',
      code: 'BRANCH_CHANGED',
    });
    expect(companyDocGet).toHaveBeenCalledTimes(1);
    expect(batchUpdate).toHaveBeenCalledTimes(0);
    expect(batchCommit).toHaveBeenCalledTimes(0);
  });

  it('resolveBranchRef 예외 + 스위치 off → 200 + 이름 fallback 쓰기(지금 동작)', async () => {
    const { ctx, batchUpdate, batchCommit, companyDocGet } = createHarness({
      branchIsolation: false,
      rejectBranchGet: true,
    });

    const res = await handleAcceptTransfer(ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true });
    expect(companyDocGet).toHaveBeenCalledTimes(1);
    expect(batchUpdate).toHaveBeenCalledTimes(2);
    expect(batchCommit).toHaveBeenCalledTimes(1);
  });

  it('정상 해석 → readBranchSwitch(Companies get) 호출 0회', async () => {
    const { ctx, batchUpdate, batchCommit, companyDocGet } = createHarness({
      branchIsolation: true,
      activeBranch: { name: '대상지점명', status: 'ACTIVE' },
    });

    const res = await handleAcceptTransfer(ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true });
    expect(companyDocGet).toHaveBeenCalledTimes(0);
    expect(batchUpdate).toHaveBeenCalledTimes(2);
    expect(batchCommit).toHaveBeenCalledTimes(1);
  });
});
