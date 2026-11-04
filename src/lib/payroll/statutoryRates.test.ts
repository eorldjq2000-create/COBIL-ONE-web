import { describe, expect, it } from 'vitest';
import {
  getStatutoryRates,
  toKSTDateString,
  DEFAULT_EMPLOYER_STABILIZATION_RATE,
  DEFAULT_LOCAL_TAX_RATE,
  DEFAULT_FREELANCER_TAX_RATE,
  DEFAULT_MEAL_DEDUCTION_LIMIT,
} from './statutoryRates';

describe('statutoryRates', () => {
  it('handles KST boundary conversion correctly (2025-12-31T15:00:00Z is 2026-01-01 KST)', () => {
    const boundaryUtc = '2025-12-31T15:00:00Z';
    expect(toKSTDateString(boundaryUtc)).toBe('2026-01-01');

    const rates = getStatutoryRates(boundaryUtc);
    expect(rates.pensionRate).toBe(0.0475);
    expect(rates.healthRate).toBe(0.03595);
    expect(rates.longTermCareRate).toBe(0.1314);
    expect(rates.pensionCap).toBe(6370000);
  });

  it('2025-12-31 yields 2025 rates (4.5%, 3.545%, 12.95%)', () => {
    const rates = getStatutoryRates('2025-12-31');
    expect(rates.pensionRate).toBe(0.045);
    expect(rates.healthRate).toBe(0.03545);
    expect(rates.longTermCareRate).toBe(0.1295);
    expect(rates.pensionCap).toBe(6370000);
    expect(rates.pensionFloor).toBe(400000);
    expect(rates.employmentRate).toBe(0.009);
  });

  it('2026-01-01 yields 2026 H1 rates (4.75%, 3.595%, 13.14%, cap 6,370,000)', () => {
    const rates = getStatutoryRates('2026-01-01');
    expect(rates.pensionRate).toBe(0.0475);
    expect(rates.healthRate).toBe(0.03595);
    expect(rates.longTermCareRate).toBe(0.1314);
    expect(rates.pensionCap).toBe(6370000);
    expect(rates.pensionFloor).toBe(400000);
    expect(rates.employmentRate).toBe(0.009);
  });

  it('2026-07-01 yields 2026 H2 rates (cap 6,590,000, floor 410,000)', () => {
    const rates = getStatutoryRates('2026-07-01');
    expect(rates.pensionRate).toBe(0.0475);
    expect(rates.healthRate).toBe(0.03595);
    expect(rates.longTermCareRate).toBe(0.1314);
    expect(rates.pensionCap).toBe(6590000);
    expect(rates.pensionFloor).toBe(410000);
    expect(rates.employmentRate).toBe(0.009);
  });

  it('supports YYYY-MM string input (e.g. 2026-03)', () => {
    const rates = getStatutoryRates('2026-03');
    expect(rates.pensionRate).toBe(0.0475);
    expect(rates.healthRate).toBe(0.03595);
    expect(rates.longTermCareRate).toBe(0.1314);
  });

  it('falls back to earliest rates for dates earlier than first period', () => {
    const rates = getStatutoryRates('2024-05-15');
    expect(rates.pensionRate).toBe(0.045);
    expect(rates.pensionCap).toBe(6170000);
    expect(rates.pensionFloor).toBe(390000);
  });

  it('falls back to latest rates for dates far in the future', () => {
    const rates = getStatutoryRates('2030-01-01');
    expect(rates.pensionRate).toBe(0.0475);
    expect(rates.pensionCap).toBe(6590000);
    expect(rates.pensionFloor).toBe(410000);
  });

  it('exports default statutory shared constants with exact values', () => {
    expect(DEFAULT_EMPLOYER_STABILIZATION_RATE).toBe(0.0025);
    expect(DEFAULT_LOCAL_TAX_RATE).toBe(0.1);
    expect(DEFAULT_FREELANCER_TAX_RATE).toBe(0.03);
    expect(DEFAULT_MEAL_DEDUCTION_LIMIT).toBe(200000);
  });
});
