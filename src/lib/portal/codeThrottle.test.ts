import { describe, it, expect } from 'vitest';
import {
  checkCodeAttempt,
  recordCodeFailure,
  recordCodeSuccess,
  type CodeThrottleState,
} from './codeThrottle';

describe('codeThrottle pure functions (§9-B 7)', () => {
  const baseTime = 1_700_000_000_000;

  it('fails 1 and 2 do not throttle, fail 3 triggers 30s delay', () => {
    let state: CodeThrottleState = {};
    const key = 'ip:test1';

    // 1st fail
    let res = recordCodeFailure(state, key, baseTime);
    state = res.newState;
    expect(res.waitMs).toBe(0);
    expect(checkCodeAttempt(state, key, baseTime).allowed).toBe(true);

    // 2nd fail (boundary: fails = 2)
    res = recordCodeFailure(state, key, baseTime + 1000);
    state = res.newState;
    expect(res.waitMs).toBe(0);
    expect(checkCodeAttempt(state, key, baseTime + 1000).allowed).toBe(true);

    // 3rd fail (boundary: fails = 3 -> 30s)
    res = recordCodeFailure(state, key, baseTime + 2000);
    state = res.newState;
    expect(res.waitMs).toBe(30_000);

    // Check throttled within delay window
    const checkThrottled = checkCodeAttempt(state, key, baseTime + 2000 + 29_999);
    expect(checkThrottled.allowed).toBe(false);
    expect(checkThrottled.waitMs).toBe(1);

    // Boundary: exactly at until (baseTime + 32_000)
    const checkExact = checkCodeAttempt(state, key, baseTime + 32_000);
    expect(checkExact.allowed).toBe(true);
  });

  it('exponential delay doubles up to 1 hour max', () => {
    let state: CodeThrottleState = {};
    const key = 'ip:test2';

    // 3 fails -> 30s
    for (let i = 0; i < 3; i++) {
      state = recordCodeFailure(state, key, baseTime).newState;
    }
    // 4th fail -> 60s
    let res = recordCodeFailure(state, key, baseTime);
    expect(res.waitMs).toBe(60_000);
    state = res.newState;

    // 5th fail -> 120s
    res = recordCodeFailure(state, key, baseTime);
    expect(res.waitMs).toBe(120_000);
    state = res.newState;

    // Simulate 15 fails -> max 3,600,000ms (1 hour)
    for (let i = 6; i <= 15; i++) {
      res = recordCodeFailure(state, key, baseTime);
      state = res.newState;
    }
    expect(res.waitMs).toBe(3_600_000);
  });

  it('different attempter key is allowed even if another is throttled', () => {
    let state: CodeThrottleState = {};
    const attackerKey = 'ip:attacker';
    const legitimateKey = 'ip:legitimate';

    for (let i = 0; i < 5; i++) {
      state = recordCodeFailure(state, attackerKey, baseTime).newState;
    }
    expect(checkCodeAttempt(state, attackerKey, baseTime + 1000).allowed).toBe(false);
    expect(checkCodeAttempt(state, legitimateKey, baseTime + 1000).allowed).toBe(true);
  });

  it('20th total failure triggers 15m invite cooldown, then 30m, up to 24h', () => {
    let state: CodeThrottleState = {};
    // 19 failures across different IPs (boundary: 19 fails)
    for (let i = 1; i <= 19; i++) {
      const res = recordCodeFailure(state, `ip:node_${i}`, baseTime);
      state = res.newState;
      expect(res.cooldownTriggered).toBe(false);
      expect(state.code_fail_total).toBe(i);
    }

    // 20th fail triggers cooldown (boundary: 20 fails)
    const res20 = recordCodeFailure(state, 'ip:node_20', baseTime);
    state = res20.newState;
    expect(res20.cooldownTriggered).toBe(true);
    expect(state.code_cooldown_count).toBe(1);
    expect(state.code_fail_total).toBe(0);
    expect(state.code_cooldown_until).toBe(baseTime + 15 * 60_000);

    // During cooldown, all keys throttled
    expect(checkCodeAttempt(state, 'ip:new_person', baseTime + 1000).allowed).toBe(false);
    expect(checkCodeAttempt(state, 'ip:new_person', baseTime + 1000).reason).toBe('INVITE_COOLDOWN');

    // Boundary: exactly at cooldown end
    expect(checkCodeAttempt(state, 'ip:new_person', baseTime + 15 * 60_000).allowed).toBe(true);

    // 2nd cooldown -> 30 minutes
    for (let i = 1; i <= 20; i++) {
      state = recordCodeFailure(state, `ip:round2_${i}`, baseTime + 15 * 60_000).newState;
    }
    expect(state.code_cooldown_count).toBe(2);
    expect(state.code_cooldown_until).toBe(baseTime + 15 * 60_000 + 30 * 60_000);
  });

  it('recordCodeSuccess clears attempter keys but keeps invite state intact', () => {
    let state: CodeThrottleState = {};
    const key1 = 'ip:user1';
    const key2 = 'dv:device1';

    state = recordCodeFailure(state, [key1, key2], baseTime).newState;
    state = recordCodeFailure(state, [key1, key2], baseTime).newState;
    expect(state.code_attempters?.[key1]?.fails).toBe(2);

    const successRes = recordCodeSuccess(state, [key1, key2]);
    expect(successRes.newState.code_attempters?.[key1]).toBeUndefined();
    expect(successRes.newState.code_attempters?.[key2]).toBeUndefined();
    expect(successRes.newState.code_fail_total).toBe(2); // total fails preserved
  });

  it('prunes map when entries exceed 50', () => {
    let state: CodeThrottleState = {};
    for (let i = 0; i < 55; i++) {
      state = recordCodeFailure(state, `ip:spam_${i}`, baseTime + i * 100).newState;
    }
    const count = Object.keys(state.code_attempters ?? {}).length;
    expect(count).toBeLessThanOrEqual(50);
  });
});
