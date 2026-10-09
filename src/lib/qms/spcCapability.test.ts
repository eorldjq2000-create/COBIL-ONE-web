import { describe, expect, it } from 'vitest';
import { calculateCapability, type SpcLimits, type SpcSpecLines } from './spc';

describe('calculateCapability', () => {
  const baseLimits: SpcLimits = {
    repN: 5,
    xbarbar: 10.1,
    rbar: 0.2,
    uclX: 10.2154,
    lclX: 9.9846,
    clX: 10.1,
    uclR: 0.4228,
    lclR: 0,
    clR: 0.2,
  };

  const baseSpec: SpcSpecLines = {
    upper: 10.5,
    lower: 9.5,
  };

  it('computes capability accurately for hand-calculated sample (both upper and lower)', () => {
    // USL 10.5, LSL 9.5, x̄̄ 10.1, R̄ 0.2, n 5
    // σ̂ = 0.2 / 2.326 = 0.0859845... -> 0.086
    // Cp = (10.5 - 9.5) / (6 * rawSigma) = 1.9383
    // Cpk = min((10.5 - 10.1)/(3 * rawSigma), (10.1 - 9.5)/(3 * rawSigma)) = 1.5507
    const result = calculateCapability(baseLimits, baseSpec);
    expect(result.reason).toBe('OK');
    expect(result.sigma).toBe(0.086);
    expect(result.cp).toBe(1.9383);
    expect(result.cpk).toBe(1.5507);
  });

  it('handles upper-only spec (one-sided)', () => {
    const result = calculateCapability(baseLimits, { upper: 10.5, lower: null });
    expect(result.reason).toBe('ONE_SIDED');
    expect(result.cp).toBeNull();
    expect(result.cpk).toBe(1.5507);
    expect(result.sigma).toBe(0.086);
  });

  it('handles lower-only spec (one-sided)', () => {
    const result = calculateCapability(baseLimits, { upper: null, lower: 9.5 });
    expect(result.reason).toBe('ONE_SIDED');
    expect(result.cp).toBeNull();
    expect(result.cpk).toBe(2.326);
    expect(result.sigma).toBe(0.086);
  });

  it('handles missing spec (both upper and lower null or missing)', () => {
    const resNullSpec = calculateCapability(baseLimits, { upper: null, lower: null });
    expect(resNullSpec.reason).toBe('NO_SPEC');
    expect(resNullSpec.cp).toBeNull();
    expect(resNullSpec.cpk).toBeNull();
    expect(resNullSpec.sigma).toBe(0.086);

    const resUndefinedSpec = calculateCapability(baseLimits, null);
    expect(resUndefinedSpec.reason).toBe('NO_SPEC');
  });

  it('returns UNSUPPORTED_N when subgroup size n is outside 2..10', () => {
    expect(calculateCapability({ ...baseLimits, repN: 1 }, baseSpec).reason).toBe('UNSUPPORTED_N');
    expect(calculateCapability({ ...baseLimits, repN: 11 }, baseSpec).reason).toBe('UNSUPPORTED_N');
  });

  it('returns ZERO_SIGMA when R̄ is 0', () => {
    const result = calculateCapability({ ...baseLimits, rbar: 0 }, baseSpec);
    expect(result.reason).toBe('ZERO_SIGMA');
    expect(result.cp).toBeNull();
    expect(result.cpk).toBeNull();
  });

  it('returns NO_LIMITS when limits is null or undefined', () => {
    const resNull = calculateCapability(null, baseSpec);
    expect(resNull.reason).toBe('NO_LIMITS');
    expect(resNull.cp).toBeNull();
    expect(resNull.cpk).toBeNull();
    expect(resNull.sigma).toBeNull();

    const resUndefined = calculateCapability(undefined, baseSpec);
    expect(resUndefined.reason).toBe('NO_LIMITS');
  });
});
