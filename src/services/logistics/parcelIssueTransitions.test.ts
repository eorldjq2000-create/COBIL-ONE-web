import { describe, expect, it } from 'vitest';
import {
  ALLOWED_TRANSITIONS,
  canTransition,
  inFlightDelta,
  inFlightWeight,
  IssueState,
  planTransition,
} from './parcelIssueTransitions';

describe('parcelIssueTransitions', () => {
  it('has 13 allowed transition rules matching §5-A', () => {
    expect(ALLOWED_TRANSITIONS).toHaveLength(13);
  });

  it('weights states correctly: PENDING, UNKNOWN, CANCEL_PENDING, ORPHAN = 1, others = 0', () => {
    expect(inFlightWeight('PENDING')).toBe(1);
    expect(inFlightWeight('UNKNOWN')).toBe(1);
    expect(inFlightWeight('CANCEL_PENDING')).toBe(1);
    expect(inFlightWeight('ORPHAN')).toBe(1);
    expect(inFlightWeight('ISSUED')).toBe(0);
    expect(inFlightWeight('FAILED')).toBe(0);
    expect(inFlightWeight('CANCELED')).toBe(0);
    expect(inFlightWeight('ORPHAN_ACKED')).toBe(0);
    expect(inFlightWeight(null)).toBe(0);
  });

  it('computes exact deltas for critical transitions', () => {
    expect(inFlightDelta('ISSUED', 'CANCEL_PENDING')).toBe(1);
    expect(inFlightDelta('CANCEL_PENDING', 'CANCELED')).toBe(-1);
    expect(inFlightDelta('CANCEL_PENDING', 'ISSUED')).toBe(-1);
    expect(inFlightDelta('FAILED', 'ORPHAN')).toBe(1);
    expect(inFlightDelta('ORPHAN', 'CANCELED')).toBe(-1);
    expect(inFlightDelta('ORPHAN', 'ORPHAN_ACKED')).toBe(-1);
  });

  it('verifies all 13 table rows move both counters identically with valid delta', () => {
    for (const rule of ALLOWED_TRANSITIONS) {
      const fromList = Array.isArray(rule.from) ? rule.from : [rule.from];
      for (const from of fromList) {
        const ctx = rule.requiresWasUnknown ? { was_unknown: true } : undefined;
        expect(canTransition(from, rule.to, ctx)).toBe(true);

        const delta = inFlightDelta(from, rule.to);
        const result = planTransition({
          from,
          to: rule.to,
          counterValues: { in_flight: 5, parcel_issue_pending: 5 },
          ctx,
        });

        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.delta).toBe(delta);
          expect(result.next.in_flight).toBe(5 + delta);
          expect(result.next.parcel_issue_pending).toBe(5 + delta);
        }
      }
    }
  });

  it('rejects 10 disallowed transitions with INVALID_TRANSITION and current state', () => {
    const disallowed: Array<[IssueState | null, IssueState, boolean?]> = [
      ['ISSUED', 'FAILED'],
      ['CANCELED', 'ISSUED'],
      ['FAILED', 'ORPHAN', false],
      ['CANCELED', 'PENDING'],
      ['UNKNOWN', 'CANCEL_PENDING'],
      ['ORPHAN_ACKED', 'ISSUED'],
      ['FAILED', 'ISSUED'],
      ['ISSUED', 'PENDING'],
      ['ORPHAN_ACKED', 'CANCELED'],
      ['CANCEL_PENDING', 'FAILED'],
    ];

    for (const [from, to, wasUnknown] of disallowed) {
      const ctx = wasUnknown !== undefined ? { was_unknown: wasUnknown } : undefined;
      expect(canTransition(from, to, ctx)).toBe(false);

      const result = planTransition({
        from,
        to,
        counterValues: { in_flight: 5, parcel_issue_pending: 5 },
        ctx,
      });

      expect(result).toEqual({
        ok: false,
        code: 'INVALID_TRANSITION',
        current: from,
      });
    }
  });

  it('rejects transitions that would cause counter to drop below 0 with COUNTER_DRIFT', () => {
    const result = planTransition({
      from: 'CANCEL_PENDING',
      to: 'CANCELED',
      counterValues: { in_flight: 0, parcel_issue_pending: 0 },
    });
    expect(result).toEqual({ ok: false, code: 'COUNTER_DRIFT' });

    const result2 = planTransition({
      from: 'PENDING',
      to: 'ISSUED',
      counterValues: { in_flight: 1, parcel_issue_pending: 0 },
    });
    expect(result2).toEqual({ ok: false, code: 'COUNTER_DRIFT' });
  });

  it('simulates 1,000 random transition sequences: never negative, returns to 0 upon completion', () => {
    let s = 123456789;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };

    const nextAllowed = (curr: IssueState | null, wasUnknown: boolean): Array<{ to: IssueState; wasUnknown?: boolean }> => {
      if (curr === null) return [{ to: 'PENDING' }];
      if (curr === 'PENDING') return [{ to: 'ISSUED' }, { to: 'FAILED' }, { to: 'UNKNOWN' }, { to: 'ORPHAN' }];
      if (curr === 'UNKNOWN') return [{ to: 'ISSUED' }, { to: 'FAILED' }, { to: 'ORPHAN' }];
      if (curr === 'ISSUED') return [{ to: 'CANCEL_PENDING' }];
      if (curr === 'CANCEL_PENDING') return [{ to: 'CANCELED' }, { to: 'ISSUED' }];
      if (curr === 'FAILED') return wasUnknown ? [{ to: 'ORPHAN', wasUnknown: true }] : [];
      if (curr === 'ORPHAN') return [{ to: 'CANCELED' }, { to: 'ORPHAN_ACKED' }];
      return [];
    };

    let counters = { in_flight: 0, parcel_issue_pending: 0 };
    const parcels: Array<{ state: IssueState | null; wasUnknown: boolean }> = [];

    for (let i = 0; i < 1000; i++) {
      let chosenIdx = -1;
      if (parcels.length < 50 && (parcels.length === 0 || rnd() < 0.25)) {
        parcels.push({ state: null, wasUnknown: false });
        chosenIdx = parcels.length - 1;
      } else {
        const nonTerminal = parcels
          .map((p, idx) => ({ p, idx }))
          .filter(({ p }) => nextAllowed(p.state, p.wasUnknown).length > 0);
        if (nonTerminal.length === 0) {
          parcels.push({ state: null, wasUnknown: false });
          chosenIdx = parcels.length - 1;
        } else {
          chosenIdx = nonTerminal[Math.floor(rnd() * nonTerminal.length)].idx;
        }
      }

      const p = parcels[chosenIdx];
      const moves = nextAllowed(p.state, p.wasUnknown);
      const chosenMove = moves[Math.floor(rnd() * moves.length)];
      const nextWasUnknown = p.state === 'UNKNOWN' && chosenMove.to === 'FAILED' ? true : p.wasUnknown;

      const plan = planTransition({
        from: p.state,
        to: chosenMove.to,
        counterValues: counters,
        ctx: chosenMove.wasUnknown || p.wasUnknown ? { was_unknown: true } : undefined,
      });

      expect(plan.ok).toBe(true);
      if (plan.ok) {
        counters = plan.next;
        expect(counters.in_flight).toBeGreaterThanOrEqual(0);
        expect(counters.parcel_issue_pending).toBeGreaterThanOrEqual(0);
        p.state = chosenMove.to;
        p.wasUnknown = nextWasUnknown;
      }
    }

    for (const p of parcels) {
      while (true) {
        const moves = nextAllowed(p.state, p.wasUnknown);
        if (moves.length === 0) break;
        const target = moves[0];
        const plan = planTransition({
          from: p.state,
          to: target.to,
          counterValues: counters,
          ctx: target.wasUnknown || p.wasUnknown ? { was_unknown: true } : undefined,
        });
        expect(plan.ok).toBe(true);
        if (plan.ok) {
          counters = plan.next;
          p.state = target.to;
        }
      }
    }

    expect(counters.in_flight).toBe(0);
    expect(counters.parcel_issue_pending).toBe(0);
  });
});
