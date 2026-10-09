import { describe, it, expect } from 'vitest';
import {
  reserveEmailClaim,
  transitionToPendingEmail,
  confirmEmailClaimBound,
  isClaimExpired,
  type PortalEmailClaimDoc,
} from './emailLease';

describe('emailLease pure functions (§9-B 4, 10b)', () => {
  const baseTime = 1_700_000_000_000;
  const MINUTE_2 = 2 * 60_000;
  const HOUR_24 = 24 * 3_600_000;
  const DAY_7 = 7 * 24 * 3_600_000;

  it('reserves new claim and keeps existing reservation without extension (§9-B 4)', () => {
    const res1 = reserveEmailClaim({
      claim: null,
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_1',
      invite_reserve_count: 0,
      nowMs: baseTime,
    });
    expect(res1.allowed).toBe(true);
    if (!res1.allowed) return;
    expect(res1.action).toBe('RESERVED');
    expect(res1.newClaim.reserved_until).toBe(baseTime + MINUTE_2);
    expect(res1.newReserveCount).toBe(1);

    // Same invite retry within 2 min: NOOP, reserved_until unchanged
    const resSame = reserveEmailClaim({
      claim: res1.newClaim,
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_1',
      invite_reserve_count: 1,
      nowMs: baseTime + 60_000,
    });
    expect(resSame.allowed).toBe(true);
    if (!resSame.allowed) return;
    expect(resSame.action).toBe('NOOP');
    expect(resSame.newClaim.reserved_until).toBe(baseTime + MINUTE_2);

    // Boundary check for expiration: reserved_until - 1 is active, reserved_until is expired
    expect(isClaimExpired(res1.newClaim, baseTime + MINUTE_2 - 1)).toBe(false);
    expect(isClaimExpired(res1.newClaim, baseTime + MINUTE_2)).toBe(true);
  });

  it('enforces invite_reserve_count limit (max 3, 4th rejected)', () => {
    const expiredClaim: PortalEmailClaimDoc = {
      state: 'RESERVED',
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_1',
      reserved_until: baseTime - 1000,
      updated_at: baseTime - 1000,
    };

    // 3rd attempt (reserve_count = 2) allowed, 4th attempt (reserve_count = 3) rejected
    const res3 = reserveEmailClaim({ claim: expiredClaim, company_code: 'C1', client_id: 'CL1', invite_id: 'inv_1', invite_reserve_count: 2, nowMs: baseTime });
    expect(res3.allowed).toBe(true);

    const res4 = reserveEmailClaim({ claim: expiredClaim, company_code: 'C1', client_id: 'CL1', invite_id: 'inv_1', invite_reserve_count: 3, nowMs: baseTime });
    expect(res4.allowed).toBe(false);
    if (!res4.allowed) expect(res4.error).toBe('INVITE_RESERVE_LIMIT');
  });

  it('handles same org takeover, other org busy, and BOUND conflicts', () => {
    const activeClaim: PortalEmailClaimDoc = {
      state: 'RESERVED',
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_old',
      reserved_until: baseTime + MINUTE_2,
      updated_at: baseTime,
    };

    // Same org takeover -> REPLACED
    const takeover = reserveEmailClaim({ claim: activeClaim, company_code: 'C1', client_id: 'CL1', invite_id: 'inv_new', invite_reserve_count: 0, nowMs: baseTime + 10_000 });
    expect(takeover.allowed).toBe(true);
    if (takeover.allowed) {
      expect(takeover.action).toBe('REPLACED');
      expect(takeover.newClaim.history?.[0].result).toBe('REPLACED');
    }

    // Different company -> EMAIL_BUSY
    const busy = reserveEmailClaim({ claim: activeClaim, company_code: 'C2', client_id: 'CL2', invite_id: 'inv_c2', invite_reserve_count: 0, nowMs: baseTime + 10_000 });
    expect(busy.allowed).toBe(false);
    if (!busy.allowed) expect(busy.error).toBe('EMAIL_BUSY');

    // BOUND claim in other company -> EMAIL_IN_OTHER_PORTAL
    const boundClaim: PortalEmailClaimDoc = { state: 'BOUND', company_code: 'C1', client_id: 'CL1', uid: 'uid_1', updated_at: baseTime };
    const otherBound = reserveEmailClaim({ claim: boundClaim, company_code: 'C2', client_id: 'CL2', invite_id: 'inv_c2', invite_reserve_count: 0, nowMs: baseTime });
    expect(otherBound.allowed).toBe(false);
    if (!otherBound.allowed) expect(otherBound.error).toBe('EMAIL_IN_OTHER_PORTAL');
  });

  it('enforces 7-day 3-uncompleted reservation limit per company (§9-B 10b)', () => {
    const claimWithHistory: PortalEmailClaimDoc = {
      state: 'RESERVED',
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_x',
      reserved_until: baseTime - 1000,
      updated_at: baseTime - 1000,
      history: [
        { company_code: 'C1', started_at: baseTime - (DAY_7 - 1), result: 'EXPIRED' },
        { company_code: 'C1', started_at: baseTime - (2 * DAY_7) / 7, result: 'EXPIRED' },
        { company_code: 'C1', started_at: baseTime - (1 * DAY_7) / 7, result: 'REPLACED' },
      ],
    };

    // 4th uncompleted for C1 -> 409 EMAIL_VERIFY_LIMIT
    const resC1 = reserveEmailClaim({ claim: claimWithHistory, company_code: 'C1', client_id: 'CL1', invite_id: 'inv_c1', invite_reserve_count: 0, nowMs: baseTime });
    expect(resC1.allowed).toBe(false);
    if (!resC1.allowed) expect(resC1.error).toBe('EMAIL_VERIFY_LIMIT');

    // C2 is unaffected
    const resC2 = reserveEmailClaim({ claim: claimWithHistory, company_code: 'C2', client_id: 'CL2', invite_id: 'inv_c2', invite_reserve_count: 0, nowMs: baseTime });
    expect(resC2.allowed).toBe(true);
  });

  it('transitions RESERVED -> PENDING_EMAIL (24h) -> BOUND', () => {
    const reservedClaim: PortalEmailClaimDoc = {
      state: 'RESERVED',
      company_code: 'C1',
      client_id: 'CL1',
      invite_id: 'inv_1',
      reserved_until: baseTime + MINUTE_2,
      updated_at: baseTime,
    };

    const pendingRes = transitionToPendingEmail({ claim: reservedClaim, company_code: 'C1', client_id: 'CL1', invite_id: 'inv_1', uid: 'user_1', nowMs: baseTime + 10_000 });
    expect(pendingRes.allowed).toBe(true);
    if (!pendingRes.allowed) return;
    expect(pendingRes.newClaim.state).toBe('PENDING_EMAIL');
    expect(pendingRes.newClaim.lease_until).toBe(baseTime + 10_000 + HOUR_24);

    // Boundary on lease_until
    expect(isClaimExpired(pendingRes.newClaim, baseTime + 10_000 + HOUR_24 - 1)).toBe(false);
    expect(isClaimExpired(pendingRes.newClaim, baseTime + 10_000 + HOUR_24)).toBe(true);

    const boundRes = confirmEmailClaimBound({ claim: pendingRes.newClaim, company_code: 'C1', client_id: 'CL1', uid: 'user_1', nowMs: baseTime + 20_000 });
    expect(boundRes.allowed).toBe(true);
    if (!boundRes.allowed) return;
    expect(boundRes.newClaim.state).toBe('BOUND');
    expect(boundRes.newClaim.history?.[0].result).toBe('BOUND');
  });
});
