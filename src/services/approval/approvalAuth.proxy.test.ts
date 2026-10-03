import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toKstDateString } from '@/lib/kst';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { resolveApproverAuth } from './approvalAuth';

describe('services/approval/approvalAuth (proxy delegation)', () => {
  let writeCount = 0;
  let storedDelegations: Array<Record<string, unknown>> = [];
  let approverUserData: Record<string, unknown> = {};

  const createQueryMock = (items: Array<Record<string, unknown>>) => ({
    _items: items,
    where: vi.fn((field: string, _op: string, val: unknown) =>
      createQueryMock(items.filter((item) => item[field] === val))
    ),
  });

  const mockTransaction = {
    get: vi.fn(async (target: unknown) => {
      if (writeCount > 0) throw new Error('Firestore Transaction error: read after write');
      const t = target as { _items?: Array<Record<string, unknown>> };
      if (t && Array.isArray(t._items)) {
        return { docs: t._items.map((item) => ({ data: () => item })) };
      }
      return { data: () => approverUserData };
    }),
    set: vi.fn(() => { writeCount++; }),
    update: vi.fn(() => { writeCount++; }),
    delete: vi.fn(() => { writeCount++; }),
  } as unknown as FirebaseFirestore.Transaction;

  const mockProxyDelegationsCollection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    writeCount = 0;
    storedDelegations = [];
    approverUserData = {
      company_code: 'COMP-A', is_approved: true, rank: '과장', role: 'STAFF', user_name: 'Proxy Kim',
    };
    mockProxyDelegationsCollection.mockImplementation(() => createQueryMock(storedDelegations));

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => col === 'Users' ? { doc: () => ({ id: 'mock-user-doc' }) } : (
        col === 'Companies' ? {
          doc: () => ({
            collection: (sub: string) => sub === 'ProxyDelegations' ? mockProxyDelegationsCollection() : {},
          }),
        } : {}
      ),
    });
  });

  it('allows approval within valid delegation period and sets skipReason with delegator_name', async () => {
    const today = toKstDateString();
    storedDelegations = [{
      delegator_uid: 'original-step-uid', delegator_name: 'Original Manager',
      proxy_uid: 'proxy-approver-uid', proxy_name: 'Proxy Kim',
      start_date: today, end_date: today, status: 'ACTIVE',
    }];

    const result = await resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'original-step-uid');
    expect(result.isMyTurn).toBe(false);
    expect(result.skipReason).toBe('대결(위임자: Original Manager)');
    expect(result.approverName).toBe('Proxy Kim');
  });

  it('rejects with 403 when delegation period has ended (yesterday)', async () => {
    storedDelegations = [{
      delegator_uid: 'original-step-uid', delegator_name: 'Original Manager',
      proxy_uid: 'proxy-approver-uid', start_date: '2020-01-01', end_date: '2020-01-02', status: 'ACTIVE',
    }];
    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'original-step-uid')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });

  it('rejects with 403 when delegation starts in the future (tomorrow)', async () => {
    storedDelegations = [{
      delegator_uid: 'original-step-uid', delegator_name: 'Original Manager',
      proxy_uid: 'proxy-approver-uid', start_date: '2099-01-01', end_date: '2099-01-05', status: 'ACTIVE',
    }];
    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'original-step-uid')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });

  it('rejects with 403 when delegation status is REVOKED', async () => {
    const today = toKstDateString();
    storedDelegations = [{
      delegator_uid: 'original-step-uid', delegator_name: 'Original Manager',
      proxy_uid: 'proxy-approver-uid', start_date: today, end_date: today, status: 'REVOKED',
    }];
    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'original-step-uid')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });

  it('rejects with 403 when delegation is for a different delegator', async () => {
    const today = toKstDateString();
    storedDelegations = [{
      delegator_uid: 'another-user-uid', delegator_name: 'Another Manager',
      proxy_uid: 'proxy-approver-uid', start_date: today, end_date: today, status: 'ACTIVE',
    }];
    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'original-step-uid')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });

  it('rejects with 403 when approver is the original requester even if delegated', async () => {
    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'req-uid', 'step-uid', undefined, undefined, 'req-uid')
    ).rejects.toThrow('기안자 본인은 결재를 승인할 수 없습니다.');
  });

  it('allows master/CEO without querying proxy delegations', async () => {
    approverUserData = { company_code: 'COMP-A', is_approved: true, rank: '대표', role: 'master', user_name: 'CEO Hong' };
    const result = await resolveApproverAuth(mockTransaction, 'COMP-A', 'ceo-uid', 'step-user-uid');
    expect(result.isMyTurn).toBe(false);
    expect(result.skipReason).toBe('대표 직권승인');
    expect(mockProxyDelegationsCollection).not.toHaveBeenCalled();
  });
});
