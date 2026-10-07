import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ProductionService } from './production.service';

const mockGetFirestore = vi.fn();
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: () => mockGetFirestore(),
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

describe('ProductionService branch isolation (BR-D6)', () => {
  let mockDb: any;
  let orderSetCalls: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    orderSetCalls = [];
  });

  const setupMockDb = ({
    userBranch,
    idempotentExists = false,
  }: {
    userBranch?: string;
    idempotentExists?: boolean;
  }) => {
    const makeDocRef = (path: string): any => ({
      id: path.split('/').pop() || 'mock-id',
      path,
      collection: vi.fn((subCol: string) => makeColRef(`${path}/${subCol}`)),
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
    });

    const makeColRef = (path: string): any => ({
      path,
      doc: vi.fn((docId?: string) => makeDocRef(`${path}/${docId || 'mock-auto-id'}`)),
    });

    const transaction = {
      get: vi.fn(async (ref: any) => {
        if (ref.path?.includes('System_Idempotency_Logs')) {
          return { exists: idempotentExists, data: () => ({}) };
        }
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn((ref: any, data: any) => {
        if (ref.path?.includes('ProductionOrders') && !ref.path?.includes('BOM_Items')) {
          orderSetCalls.push({ ref, data });
        }
      }),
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
        return makeColRef(col);
      }),
      runTransaction: vi.fn(async (cb: any) => cb(transaction)),
    };
    mockGetFirestore.mockReturnValue(mockDb);
  };

  const basePayload = {
    idempotency_key: 'idem-prod-001',
    product_id: 'PRD-01',
    product_name: '완제품 1',
    quantity: 10,
    due_date: '2026-10-15',
  };

  it('(a) 작성자 Users branch_uid B1 → ProductionOrders.branch_uid B1', async () => {
    setupMockDb({ userBranch: 'B1' });
    await ProductionService.createOrder('COMP_A', basePayload as any, 'u-b1');

    expect(orderSetCalls.length).toBe(1);
    expect(orderSetCalls[0].data.branch_uid).toBe('B1');
    const keys = Object.keys(orderSetCalls[0].data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(b) 작성자 지점 없음 → ProductionOrders.branch_uid HQ', async () => {
    setupMockDb({});
    await ProductionService.createOrder('COMP_A', basePayload as any, 'u-nohq');

    expect(orderSetCalls.length).toBe(1);
    expect(orderSetCalls[0].data.branch_uid).toBe('HQ');
  });

  it('(c) payload에 branch_uid가 있어도 작성자 지점 적용 & actorBranch 직접 전달 시 그 값', async () => {
    setupMockDb({ userBranch: 'B1' });
    await ProductionService.createOrder(
      'COMP_A',
      { ...basePayload, branch_uid: 'PAYLOAD_X' } as any,
      'u-b1',
      'BRANCH_2'
    );

    expect(orderSetCalls.length).toBe(1);
    expect(orderSetCalls[0].data.branch_uid).toBe('BRANCH_2');
  });

  it('(f) 멱등성 충돌 시 거절 → 쓰기 0', async () => {
    setupMockDb({ userBranch: 'B1', idempotentExists: true });
    await expect(
      ProductionService.createOrder('COMP_A', basePayload as any, 'u-b1')
    ).rejects.toThrow('Idempotency collision');

    expect(orderSetCalls.length).toBe(0);
  });
});
