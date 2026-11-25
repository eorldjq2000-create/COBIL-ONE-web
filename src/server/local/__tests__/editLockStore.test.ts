import { it, expect } from 'vitest';
import {
  EDIT_LOCK_TTL_MS,
  acquireEditLock,
  clearAllEditLocksForTest,
  getEditLock,
  heartbeatEditLock,
  releaseEditLock,
} from '../editLockStore';

it('editLockStore handles acquire, conflict, TTL expiry, release, and force takeover', () => {
  clearAllEditLocksForTest();
  const base = 1_700_000_000_000;

  const first = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    user_id: 'u1',
    userName: '김철수',
    tabId: 'tab-a',
    now: base,
  });
  expect(first.acquired).toBe(true);
  expect(first.lockedByOther).toBe(false);

  const conflict = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm2',
    user_id: 'u2',
    userName: '이영희',
    tabId: 'tab-b',
    now: base + 5_000,
  });
  expect(conflict.acquired).toBe(false);
  expect(conflict.lockedByOther).toBe(true);
  expect(conflict.lock?.userName).toBe('김철수');

  // Force takeover ("무시하고 열기")
  const takeover = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm2',
    user_id: 'u2',
    userName: '이영희',
    tabId: 'tab-b',
    force: true,
    now: base + 6_000,
  });
  expect(takeover.acquired).toBe(true);
  expect(takeover.takenOverFrom?.userName).toBe('김철수');

  // Original holder sees takenOverBy on next heartbeat
  const origBeat = heartbeatEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    tabId: 'tab-a',
    now: base + 10_000,
  });
  expect(origBeat.acquired).toBe(false);
  expect(origBeat.takenOverBy).toBe('이영희');

  // Cross-company isolation
  const otherCompany = acquireEditLock({
    companyId: 'comp-2',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm3',
    user_id: 'u3',
    userName: '박민수',
    tabId: 'tab-c',
    now: base + 11_000,
  });
  expect(otherCompany.acquired).toBe(true);

  // TTL expiration frees lock automatically
  expect(getEditLock('comp-1', '/orders/purchase-orders', base + 6_000 + EDIT_LOCK_TTL_MS + 1)).toBe(null);

  // Release only deletes own lock
  const reacquired = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    user_id: 'u1',
    userName: '김철수',
    tabId: 'tab-a',
    now: base + 100_000,
  });
  expect(reacquired.acquired).toBe(true);
  expect(releaseEditLock({ companyId: 'comp-1', resourceKey: '/orders/purchase-orders', memberId: 'm2', tabId: 'tab-b', now: base + 101_000 })).toBe(false);
  expect(releaseEditLock({ companyId: 'comp-1', resourceKey: '/orders/purchase-orders', memberId: 'm1', tabId: 'tab-a', now: base + 101_000 })).toBe(true);
});
