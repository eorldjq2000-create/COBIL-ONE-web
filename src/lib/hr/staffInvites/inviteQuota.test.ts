import { describe, expect, it } from 'vitest';
import { computeSeatUsage } from './inviteQuota';

describe('computeSeatUsage', () => {
  it('allows adding within available capacity', () => {
    const res = computeSeatUsage({
      currentStaff: 4,
      pendingInvites: 2,
      adding: 2,
      maxStaff: 10,
    });

    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(2);
    expect(res.current).toBe(4);
    expect(res.pending).toBe(2);
    expect(res.adding).toBe(2);
    expect(res.max).toBe(10);
  });

  it('allows exact fit to maximum seats', () => {
    const res = computeSeatUsage({
      currentStaff: 5,
      pendingInvites: 3,
      adding: 2,
      maxStaff: 10,
    });

    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(0);
  });

  it('rejects when adding exceeds capacity by 1', () => {
    const res = computeSeatUsage({
      currentStaff: 5,
      pendingInvites: 3,
      adding: 3,
      maxStaff: 10,
    });

    expect(res.allowed).toBe(false);
    expect(res.remaining).toBe(-1);
  });

  it('handles zero or negative parameters safely', () => {
    const res = computeSeatUsage({
      currentStaff: -1,
      pendingInvites: 0,
      adding: 0,
      maxStaff: 5,
    });

    expect(res.allowed).toBe(true);
    expect(res.remaining).toBe(5);
  });
});
