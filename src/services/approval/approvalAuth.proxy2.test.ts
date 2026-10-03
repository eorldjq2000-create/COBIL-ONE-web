import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toKstDateString } from '@/lib/kst';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { resolveApproverAuth } from './approvalAuth';

describe('services/approval/approvalAuth.proxy2 (delegator & proxy mismatch)', () => {
  let storedDelegations: Array<Record<string, unknown>> = [];
  const approverUserData = {
    company_code: 'COMP-A',
    is_approved: true,
    rank: '과장',
    role: 'STAFF',
    user_name: 'Proxy Kim',
  };

  const createQueryMock = (items: Array<Record<string, unknown>>) => ({
    _items: items,
    where: vi.fn((field: string, _op: string, val: unknown) =>
      createQueryMock(items.filter((item) => item[field] === val))
    ),
  });

  const mockTransaction = {
    get: vi.fn(async (target: unknown) => {
      const t = target as { _items?: Array<Record<string, unknown>> };
      if (t && Array.isArray(t._items)) {
        return { docs: t._items.map((item) => ({ data: () => item })) };
      }
      return { data: () => approverUserData };
    }),
    set: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  } as unknown as FirebaseFirestore.Transaction;

  beforeEach(() => {
    vi.clearAllMocks();
    storedDelegations = [];
    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) =>
        col === 'Users'
          ? { doc: () => ({ id: 'mock-user-doc' }) }
          : col === 'Companies'
          ? {
              doc: () => ({
                collection: (sub: string) =>
                  sub === 'ProxyDelegations' ? createQueryMock(storedDelegations) : {},
              }),
            }
          : {},
    });
  });

  it('rejects with 403 when delegation was created by someone other than stepUid', async () => {
    const today = toKstDateString();
    storedDelegations = [
      {
        delegator_uid: 'other-manager-2',
        delegator_name: 'Other Manager',
        proxy_uid: 'proxy-approver-uid',
        proxy_name: 'Proxy Kim',
        start_date: today,
        end_date: today,
        status: 'ACTIVE',
      },
    ];

    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-approver-uid', 'step-manager-1')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });

  it('rejects with 403 when proxy_uid in delegation does not match approverUid', async () => {
    const today = toKstDateString();
    storedDelegations = [
      {
        delegator_uid: 'step-manager-1',
        delegator_name: 'Step Manager',
        proxy_uid: 'proxy-other',
        proxy_name: 'Other Proxy',
        start_date: today,
        end_date: today,
        status: 'ACTIVE',
      },
    ];

    await expect(
      resolveApproverAuth(mockTransaction, 'COMP-A', 'proxy-me-uid', 'step-manager-1')
    ).rejects.toThrow('순번 외 직권 승인은 대표(master)만 가능합니다.');
  });
});
