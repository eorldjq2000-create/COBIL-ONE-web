import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EDIT_LOCK_TTL_MS,
  acquireEditLock,
  clearAllEditLocksForTest,
  getEditLock,
  heartbeatEditLock,
  releaseEditLock,
} from '../editLockStore';

test('editLockStore handles acquire, conflict, TTL expiry, release, and force takeover', () => {
  clearAllEditLocksForTest();
  const base = 1_700_000_000_000;

  const first = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    userId: 'u1',
    userName: '김철수',
    tabId: 'tab-a',
    now: base,
  });
  assert.equal(first.acquired, true);
  assert.equal(first.lockedByOther, false);

  const conflict = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm2',
    userId: 'u2',
    userName: '이영희',
    tabId: 'tab-b',
    now: base + 5_000,
  });
  assert.equal(conflict.acquired, false);
  assert.equal(conflict.lockedByOther, true);
  assert.equal(conflict.lock?.userName, '김철수');

  // Force takeover ("무시하고 열기")
  const takeover = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm2',
    userId: 'u2',
    userName: '이영희',
    tabId: 'tab-b',
    force: true,
    now: base + 6_000,
  });
  assert.equal(takeover.acquired, true);
  assert.equal(takeover.takenOverFrom?.userName, '김철수');

  // Original holder sees takenOverBy on next heartbeat
  const origBeat = heartbeatEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    tabId: 'tab-a',
    now: base + 10_000,
  });
  assert.equal(origBeat.acquired, false);
  assert.equal(origBeat.takenOverBy, '이영희');

  // Cross-company isolation
  const otherCompany = acquireEditLock({
    companyId: 'comp-2',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm3',
    userId: 'u3',
    userName: '박민수',
    tabId: 'tab-c',
    now: base + 11_000,
  });
  assert.equal(otherCompany.acquired, true);

  // TTL expiration frees lock automatically
  assert.equal(getEditLock('comp-1', '/orders/purchase-orders', base + 6_000 + EDIT_LOCK_TTL_MS + 1), null);

  // Release only deletes own lock
  const reacquired = acquireEditLock({
    companyId: 'comp-1',
    resourceKey: '/orders/purchase-orders',
    memberId: 'm1',
    userId: 'u1',
    userName: '김철수',
    tabId: 'tab-a',
    now: base + 100_000,
  });
  assert.equal(reacquired.acquired, true);
  assert.equal(releaseEditLock({ companyId: 'comp-1', resourceKey: '/orders/purchase-orders', memberId: 'm2', tabId: 'tab-b', now: base + 101_000 }), false);
  assert.equal(releaseEditLock({ companyId: 'comp-1', resourceKey: '/orders/purchase-orders', memberId: 'm1', tabId: 'tab-a', now: base + 101_000 }), true);
});
