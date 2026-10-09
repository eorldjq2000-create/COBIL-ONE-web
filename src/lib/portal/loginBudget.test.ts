import { describe, it, expect } from 'vitest';
import {
  checkLoginBudget,
  recordLoginFailure,
  recordLoginSuccess,
  type LoginLockState,
} from './loginBudget';

describe('loginBudget pure functions (§9-B 14, 15)', () => {
  const baseTime = 1_700_000_000_000;

  it('IP budget is 5: 4 fails allowed, 5th fail throttles IP for 1 min without locking account', () => {
    let state: LoginLockState = {};
    const ipKey = 'ip:client1';

    for (let i = 1; i <= 4; i++) {
      const res = recordLoginFailure(state, ipKey, false, baseTime + i * 1000);
      state = res.newState;
      expect(res.sourceThrottled).toBe(false);
      expect(checkLoginBudget(state, ipKey, false, baseTime + i * 1000).allowed).toBe(true);
    }

    // 5th fail (boundary: 5 fails) -> 1 min delay on this IP
    const res5 = recordLoginFailure(state, ipKey, false, baseTime + 5000);
    state = res5.newState;
    expect(res5.sourceThrottled).toBe(true);
    expect(res5.accountLocked).toBe(false);
    expect(state.nd_locked_until).toBeUndefined();

    // 6th attempt is throttled
    const checkThrottled = checkLoginBudget(state, ipKey, false, baseTime + 5000 + 59_999);
    expect(checkThrottled.allowed).toBe(false);
    expect(checkThrottled.reason).toBe('SOURCE_THROTTLED');

    // Other IP can still attempt and is allowed
    expect(checkLoginBudget(state, 'ip:other', false, baseTime + 6000).allowed).toBe(true);

    // Boundary: exactly at until (baseTime + 5000 + 60_000)
    expect(checkLoginBudget(state, ipKey, false, baseTime + 65_000).allowed).toBe(true);
  });

  it('exponential delay doubles up to 60 min for source', () => {
    let state: LoginLockState = {};
    const ipKey = 'ip:client2';
    // 5 fails -> 1 min
    for (let i = 0; i < 5; i++) {
      state = recordLoginFailure(state, ipKey, false, baseTime).newState;
    }
    // 6th fail -> 2 min
    let res = recordLoginFailure(state, ipKey, false, baseTime + 60_000);
    expect(res.waitMs).toBe(120_000);
    state = res.newState;
    // 7th fail -> 4 min
    res = recordLoginFailure(state, ipKey, false, baseTime + 180_000);
    expect(res.waitMs).toBe(240_000);
    state = res.newState;

    // Fast-forward to 12 fails -> max 3,600,000ms (60 min)
    for (let i = 8; i <= 12; i++) {
      res = recordLoginFailure(state, ipKey, false, baseTime + i * 1000);
      state = res.newState;
    }
    expect(res.waitMs).toBe(3_600_000);
  });

  it('net budget is 10: 9 fails allowed, 10th triggers delay', () => {
    let state: LoginLockState = {};
    const netKey = 'net:subnet1';

    for (let i = 1; i <= 9; i++) {
      state = recordLoginFailure(state, netKey, false, baseTime + i * 1000).newState;
      expect(checkLoginBudget(state, netKey, false, baseTime + i * 1000).allowed).toBe(true);
    }
    const res10 = recordLoginFailure(state, netKey, false, baseTime + 10_000);
    expect(res10.sourceThrottled).toBe(true);
    expect(res10.waitMs).toBe(60_000);
  });

  it('single IP cannot lock account: nd_fails capped at 5 for that IP in window', () => {
    let state: LoginLockState = {};
    const ipKey = 'ip:single';

    // 10 failed attempts from same IP (waiting out delays)
    for (let i = 1; i <= 10; i++) {
      state = recordLoginFailure(state, ipKey, false, baseTime + i * 65_000).newState;
    }
    expect(state.nd_fails).toBe(5);
    expect(state.nd_locked_until).toBeUndefined();
  });

  it('distributed attack (20 fails across multiple IPs) locks account for 1 min', () => {
    let state: LoginLockState = {};

    // 4 IPs each failing 5 times = 20 total fails
    for (let ip = 1; ip <= 4; ip++) {
      for (let attempt = 1; attempt <= 5; attempt++) {
        const is20th = ip === 4 && attempt === 5;
        const res = recordLoginFailure(state, `ip:node_${ip}`, false, baseTime + (ip * 10 + attempt) * 100);
        state = res.newState;
        if (is20th) {
          expect(res.accountLocked).toBe(true);
          expect(state.nd_lock_count).toBe(1);
          expect(state.nd_locked_until).toBe(baseTime + (ip * 10 + attempt) * 100 + 60_000);
        } else {
          expect(res.accountLocked).toBe(false);
        }
      }
    }

    // New device is locked (423)
    const newDevCheck = checkLoginBudget(state, 'ip:fresh', false, baseTime + 5000);
    expect(newDevCheck.allowed).toBe(false);
    expect(newDevCheck.reason).toBe('ACCOUNT_LOCKED');

    // Known device bypasses account lock
    const knownDevCheck = checkLoginBudget(state, 'ip:fresh', true, baseTime + 5000);
    expect(knownDevCheck.allowed).toBe(true);
  });

  it('recordLoginSuccess clears source keys and resets lock counts', () => {
    let state: LoginLockState = {
      nd_lock_count: 2,
      last_lock_at: baseTime,
    };
    state = recordLoginFailure(state, 'ip:mine', false, baseTime + 1000).newState;

    // Within 24 hours: lock count preserved
    let res = recordLoginSuccess(state, 'ip:mine', baseTime + 10_000);
    expect(res.newState.sources?.['ip:mine']).toBeUndefined();
    expect(res.newState.nd_lock_count).toBe(2);

    // After 24 hours (boundary: 24h): nd_lock_count reset to 0
    res = recordLoginSuccess(state, 'ip:mine', baseTime + 24 * 3_600_000);
    expect(res.newState.nd_lock_count).toBe(0);
  });
});
