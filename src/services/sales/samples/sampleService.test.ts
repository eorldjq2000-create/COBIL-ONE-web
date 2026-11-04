import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSampleRequest } from './sampleCreateService';
import { transitionSampleRequest } from './sampleTransitionService';
import { listSampleRequests, getSampleRequestById } from './sampleQueryService';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  generateDocNumber: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: mocks.generateDocNumber,
}));

vi.mock('@/lib/finance/monthLock', async () => {
  const actual = await vi.importActual<any>('@/lib/finance/monthLock');
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});

let mockStore: Record<string, any>;
const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = 'doc_auto_1') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId,
        path: p,
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        set: async (d: any) => { mockStore[p] = { ...d }; },
        update: async (d: any) => {
          if (!(p in mockStore)) throw new Error(`Doc not found: ${p}`);
          mockStore[p] = { ...mockStore[p], ...d };
        },
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
      };
    },
    orderBy: () => ({
      limit: () => ({
        get: async () => ({
          docs: Object.keys(mockStore).filter((k) => k.startsWith(`${colPath}/`))
            .map((k) => ({ id: k.split('/').pop()!, data: () => mockStore[k] })),
        }),
      }),
      get: async () => ({
        docs: Object.keys(mockStore).filter((k) => k.startsWith(`${colPath}/`))
          .map((k) => ({ id: k.split('/').pop()!, data: () => mockStore[k] })),
      }),
    }),
  }),
  runTransaction: async (fn: any) => {
    const tx = {
      get: async (ref: any) => ({ exists: ref.path in mockStore, data: () => mockStore[ref.path] }),
      update: (ref: any, data: any) => { mockStore[ref.path] = { ...mockStore[ref.path], ...data }; },
      set: (ref: any, data: any) => { mockStore[ref.path] = { ...data }; },
    };
    return fn(tx);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

describe('Sample Services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.generateDocNumber.mockResolvedValue('SP-202611-0001');
    mocks.assertMonthOpen.mockResolvedValue(undefined);
  });

  it('createSampleRequest: SP 번호와 초기 REQUESTED 상태로 생성된다', async () => {
    const res = await createSampleRequest(
      'COMP_A',
      {
        client_id: 'C_1',
        client_name: '한빛상사',
        items: [{ item_id: 'IT_1', item_name: '신제품B', qty: 3, unit_cost: 2000 }],
      },
      { uid: 'U_1', name: '영업사원' }
    );
    expect(res.sample_no).toBe('SP-202611-0001');
    expect(res.status).toBe('REQUESTED');
    expect(res.stock_out_completed).toBe(false);
    expect(res.history[0].action).toBe('REQUEST');
  });

  it('transitionSampleRequest: 잘못된 전이는 거절된다', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = { id: 's1', status: 'REQUESTED', history: [], items: [] };
    await expect(transitionSampleRequest('COMP_A', 's1', { to_status: 'RETURNED' }, { uid: 'u1' })).rejects.toThrow();
  });

  it('transitionSampleRequest: SHIPPED 시 회계 마감된 달이면 거절된다', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = { id: 's1', status: 'REQUESTED', history: [], items: [] };
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-11'));
    await expect(
      transitionSampleRequest('COMP_A', 's1', { to_status: 'SHIPPED', shipment_date: '2026-11-02' }, { uid: 'u1' })
    ).rejects.toThrow(AccountingMonthLockedError);
  });

  it('transitionSampleRequest: SHIPPED 전이 시 재고 차감 및 출고 트랜잭션 기록', async () => {
    mockStore['Companies/COMP_A/SampleRequests/s1'] = {
      id: 's1', sample_no: 'SP-001', status: 'REQUESTED', history: [],
      items: [{ item_id: 'IT_1', item_name: '신제품B', qty: 3 }],
    };
    mockStore['Companies/COMP_A/Lists/default/Items/IT_1'] = { qty: 10, item_name: '신제품B' };

    const res = await transitionSampleRequest(
      'COMP_A', 's1', { to_status: 'SHIPPED', shipment_date: '2026-11-02' }, { uid: 'u1', name: '영업담당' }
    );
    expect(res.status).toBe('SHIPPED');
    expect(res.stock_out_completed).toBe(true);
    expect(mockStore['Companies/COMP_A/Lists/default/Items/IT_1'].qty).toBe(7);

    const itKeys = Object.keys(mockStore).filter((k) => k.includes('Inventory_Transactions'));
    expect(itKeys.length).toBeGreaterThan(0);
    expect(mockStore[itKeys[0]].reason).toBe('SAMPLE');
  });

  it('transitionSampleRequest: CLOSED(ACCEPTED) 전이 시 연결된 기회를 PROPOSAL로 전이', async () => {
    mockStore['Companies/COMP_A/SalesOpportunities/OPP_1'] = { stage: 'QUALIFIED', opportunity_name: '한빛 신제품 도입건' };
    mockStore['Companies/COMP_A/SampleRequests/s1'] = {
      id: 's1', sample_no: 'SP-001', opportunity_id: 'OPP_1', status: 'SHIPPED', history: [], items: [],
    };
    const res = await transitionSampleRequest('COMP_A', 's1', { to_status: 'CLOSED', result: 'ACCEPTED' }, { uid: 'u1' });
    expect(res.status).toBe('CLOSED');
    expect(res.result).toBe('ACCEPTED');
    expect(mockStore['Companies/COMP_A/SalesOpportunities/OPP_1'].stage).toBe('PROPOSAL');
  });

  it('listSampleRequests / getSampleRequestById: 지점 격리 동작 확인', async () => {
    mockStore['Companies/COMP_A'] = { branch_isolation: true };
    mockStore['Companies/COMP_A/SampleRequests/s_b1'] = { id: 's_b1', branch_uid: 'BRANCH_1', status: 'REQUESTED' };
    mockStore['Companies/COMP_A/SampleRequests/s_b2'] = { id: 's_b2', branch_uid: 'BRANCH_2', status: 'REQUESTED' };

    const userBranch1 = { role: 'user', branch_uid: 'BRANCH_1' };
    const list = await listSampleRequests('COMP_A', userBranch1);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('s_b1');

    const singleB2 = await getSampleRequestById('COMP_A', 's_b2', userBranch1);
    expect(singleB2).toBeNull();
  });
});
