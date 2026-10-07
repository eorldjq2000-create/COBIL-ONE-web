import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeMpsPlanRun } from './mpsPlanRun';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
}));

vi.mock('@/lib/mrp/mrpDataLoader', () => ({
  loadMrpInput: vi.fn(async () => ({
    root: { itemId: 'item-1', itemName: '완제품', children: [] },
  })),
}));

vi.mock('@/lib/mrp/bomExplosionEngine', () => ({
  explodeBOM: vi.fn(() => ({
    materials: [],
    totalEstimatedCost: 1000,
    cycleItems: [],
  })),
}));

vi.mock('@/lib/mrp/mrpRunStore', () => ({
  computeRunId: vi.fn(() => 'run-123'),
  saveMrpRun: vi.fn(async () => {}),
}));

describe('executeMpsPlanRun branch_uid recording (BR-D3)', () => {
  let createdOrders: any[] = [];
  let planData: any = null;
  let userData: any = null;

  const mockDb = {
    collection: vi.fn((col: string) => {
      if (col === 'Users') {
        return {
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: userData !== null,
              data: () => userData || {},
            })),
          })),
        };
      }
      return {
        doc: vi.fn((docId: string) => ({
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId: string) => ({
              get: vi.fn(async () => {
                if (subCol === 'MpsPlans') {
                  return { exists: planData !== null, data: () => planData };
                }
                if (subCol === 'ProductionOrders') {
                  return { exists: false };
                }
                if (subCol === 'BOM') {
                  return { exists: false };
                }
                return { exists: false };
              }),
              where: vi.fn().mockReturnThis(),
              limit: vi.fn().mockReturnThis(),
              create: vi.fn(async (payload: any) => {
                createdOrders.push(payload);
              }),
              update: vi.fn(async () => {}),
            })),
            where: vi.fn(() => ({
              limit: vi.fn(() => ({
                get: vi.fn(async () => ({ empty: true, docs: [] })),
              })),
            })),
          })),
        })),
      };
    }),
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    createdOrders = [];
    planData = {
      status: 'CONFIRMED',
      item_code: 'item-1',
      scheduled_qty: 10,
      scheduled_date: '2026-10-30',
    };
    userData = null;
  });

  it('(d) 원천 MpsPlans 의 branch_uid 가 우선 적용된다', async () => {
    planData.branch_uid = 'B-PLAN';
    userData = { branch_uid: 'B-USER' };

    const results = await executeMpsPlanRun(mockDb, 'COMP-A', ['plan-1'], 'uid-1');
    expect(results[0].status).toBe('CREATED');
    expect(createdOrders.length).toBe(1);
    expect(createdOrders[0].branch_uid).toBe('B-PLAN');
  });

  it('(a) 원천에 지점 없으면 작성자 branch_uid B-USER 적용', async () => {
    userData = { branch_uid: 'B-USER' };

    const results = await executeMpsPlanRun(mockDb, 'COMP-A', ['plan-1'], 'uid-1');
    expect(results[0].status).toBe('CREATED');
    expect(createdOrders.length).toBe(1);
    expect(createdOrders[0].branch_uid).toBe('B-USER');
  });

  it('(b) 원천/작성자 모두 지점 없으면 HQ 적용', async () => {
    userData = {};

    const results = await executeMpsPlanRun(mockDb, 'COMP-A', ['plan-1'], 'uid-1');
    expect(results[0].status).toBe('CREATED');
    expect(createdOrders.length).toBe(1);
    expect(createdOrders[0].branch_uid).toBe('HQ');
  });

  it('(f) CONFIRMED 상태가 아니면 거절 -> ProductionOrders 쓰기 0', async () => {
    planData.status = 'DRAFT';

    const results = await executeMpsPlanRun(mockDb, 'COMP-A', ['plan-1'], 'uid-1');
    expect(results[0].status).toBe('NOT_CONFIRMED');
    expect(createdOrders.length).toBe(0);
  });
});
