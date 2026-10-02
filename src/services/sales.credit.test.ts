import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SalesService, CreditLimitExceededError, CreditOverrideForbiddenError, type UserRankContext,
} from './sales.service';
import { SalesOrderPayload } from '@/validators/scm.schema';

const mockTransaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };

function createMockDoc(path: string) {
  return {
    id: path.split('/').pop() || 'mock-id',
    _path: path,
    collection: (sub: string) => createMockCollection(`${path}/${sub}`),
  };
}

function createMockCollection(path: string) {
  const col = {
    _path: path,
    doc: (docId?: string) => createMockDoc(`${path}/${docId || 'auto-id'}`),
    where: () => col,
  };
  return col;
}

const mockDb = {
  collection: (name: string) => createMockCollection(name),
  runTransaction: vi.fn(async (cb: (tx: typeof mockTransaction) => Promise<unknown>) => cb(mockTransaction)),
};

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => mockDb),
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn(async () => 'SO-202610-00001'),
}));

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: vi.fn(async () => [
    { id: 'item-001', listId: 'wh-main', ref: {}, data: { price: 5000, quantity: 50, sku_code: 'SKU-001', item_name: '볼트' } },
  ]),
}));

function getOrderSetCall(): Record<string, unknown> | undefined {
  const calls = mockTransaction.set.mock.calls as Array<[{ _path?: string }, Record<string, unknown>]>;
  for (const call of calls) {
    const p = call[0]?._path;
    if (p && p.includes('SalesOrders') && !p.includes('System_Idempotency_Logs')) {
      return call[1];
    }
  }
  return undefined;
}

describe('SalesService credit limit enforcement', () => {
  const basePayload: SalesOrderPayload = {
    idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
    client_id: 'client-1', client_name: '고객사A', branch_id: 'branch-1', delivery_date: '2026-10-15',
    items: [{ item_id: 'item-001', item_name: '볼트', quantity: 100 }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('한도 안 통과: 총 여신 노출액이 한도 이내이면 정상 통과하고 저장한다', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 10000000 }) };
      if (p.includes('clientReceivables')) {
        return { docs: [{ data: () => ({ type: 'SALE', amount: 2000000 }) }] };
      }
      return { exists: false };
    });

    const orderId = await SalesService.createOrder('COMP-TEST', basePayload, 'user-1', 'staff');
    expect(orderId).toBeDefined();
    expect(mockTransaction.set).toHaveBeenCalled();
  });

  it('초과 409·쓰기 0: 한도를 초과하고 예외 승인이 없으면 409 오류 및 쓰기 0', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 2000000 }) };
      if (p.includes('clientReceivables')) {
        return { docs: [{ data: () => ({ type: 'SALE', amount: 1800000 }) }] };
      }
      return { exists: false };
    });

    await expect(SalesService.createOrder('COMP-TEST', basePayload, 'user-1', 'staff')).rejects.toThrow(
      CreditLimitExceededError
    );
    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('한도 0 무제한: credit_limit가 0이면 한도 제한 없이 통과한다', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 0 }) };
      return { exists: false };
    });

    const orderId = await SalesService.createOrder('COMP-TEST', basePayload, 'user-1', 'staff');
    expect(orderId).toBeDefined();
    expect(mockTransaction.set).toHaveBeenCalled();
  });

  it('부장(70) 예외 요청 403·쓰기 0: 직급 가중치 80 미만은 예외 권한 없음', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 2000000 }) };
      if (p.includes('clientReceivables')) {
        return { docs: [{ data: () => ({ type: 'SALE', amount: 1800000 }) }] };
      }
      return { exists: false };
    });

    const bujangUser: UserRankContext = { role: 'staff', rank: '부장' };
    await expect(
      SalesService.createOrder('COMP-TEST', basePayload, 'user-1', bujangUser, {
        credit_override: { reason: '부장 결재 요청' },
      })
    ).rejects.toThrow(CreditOverrideForbiddenError);

    expect(mockTransaction.set).not.toHaveBeenCalled();
  });

  it('지점장(80) 예외 통과·기록: 직급 가중치 80 이상은 예외 승인 기록 후 통과', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 2000000 }) };
      if (p.includes('clientReceivables')) {
        return { docs: [{ data: () => ({ type: 'SALE', amount: 1800000 }) }] };
      }
      return { exists: false };
    });

    const branchManager: UserRankContext = { role: 'staff', rank: '지점장' };
    const orderId = await SalesService.createOrder('COMP-TEST', basePayload, 'user-1', branchManager, {
      credit_override: { reason: '지점장 긴급 승인' },
    });

    expect(orderId).toBeDefined();
    expect(mockTransaction.set).toHaveBeenCalled();
    const orderData = getOrderSetCall();
    expect(orderData?.credit_override).toEqual(
      expect.objectContaining({
        by: 'user-1',
        reason: '지점장 긴급 승인',
        exceeded_amount: 350000,
      })
    );
  });

  it('본문 role: master 무시: 서버 인증 토큰 정보만 신뢰하며 본문 role은 무시', async () => {
    mockTransaction.get.mockImplementation(async (ref: { _path?: string }) => {
      const p = ref?._path || '';
      if (p.includes('System_Idempotency_Logs')) return { exists: false };
      if (p.includes('Clients/client-1')) return { exists: true, data: () => ({ credit_limit: 2000000 }) };
      if (p.includes('clientReceivables')) {
        return { docs: [{ data: () => ({ type: 'SALE', amount: 1800000 }) }] };
      }
      return { exists: false };
    });

    const spoofedPayload = { ...basePayload, role: 'master' };
    const bujangUser: UserRankContext = { role: 'staff', rank: '부장' };

    await expect(
      SalesService.createOrder('COMP-TEST', spoofedPayload, 'user-1', bujangUser, {
        credit_override: { reason: '마스터 사칭 시도' },
      })
    ).rejects.toThrow(CreditOverrideForbiddenError);

    expect(mockTransaction.set).not.toHaveBeenCalled();
  });
});
