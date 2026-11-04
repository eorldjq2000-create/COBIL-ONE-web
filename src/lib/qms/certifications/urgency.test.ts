import { describe, it, expect } from 'vitest';
import {
  calculateCertificationUrgency,
  formatWireframeHeader,
  calculateDaysDifference,
} from './urgency';

describe('Certification Urgency Calculations', () => {
  it('matches WIREFRAME.md example exactly', () => {
    // WIREFRAME.md: "ISO 9001 · KSA · 만료 2027-03-01 · 다음 사후심사 2026-12-10(D-36)"
    const baseDate = '2026-11-04';
    const result = formatWireframeHeader(
      'ISO 9001',
      'KSA',
      '2027-03-01',
      ['2026-12-10', '2027-12-10'],
      baseDate
    );
    expect(result).toBe(
      'ISO 9001 · KSA · 만료 2027-03-01 · 다음 사후심사 2026-12-10(D-36)'
    );
  });

  it('detects EXPIRED when expires date is past', () => {
    const baseDate = '2026-11-04';
    const calc = calculateCertificationUrgency('2026-11-01', [], baseDate);
    expect(calc.isExpired).toBe(true);
    expect(calc.urgency).toBe('EXPIRED');
    expect(calc.daysUntilExpires).toBe(-3);
  });

  it('detects EXPIRE_D30 and EXPIRE_D60', () => {
    const baseDate = '2026-11-04';
    const calc30 = calculateCertificationUrgency('2026-11-20', [], baseDate);
    expect(calc30.urgency).toBe('EXPIRE_D30');
    expect(calc30.daysUntilExpires).toBe(16);

    const calc60 = calculateCertificationUrgency('2026-12-20', [], baseDate);
    expect(calc60.urgency).toBe('EXPIRE_D60');
    expect(calc60.daysUntilExpires).toBe(46);
  });

  it('detects SURVEILLANCE_D30 and SURVEILLANCE_D60', () => {
    const baseDate = '2026-11-04';
    const calcSurv30 = calculateCertificationUrgency(
      '2028-01-01',
      ['2026-11-25'],
      baseDate
    );
    expect(calcSurv30.urgency).toBe('SURVEILLANCE_D30');
    expect(calcSurv30.daysUntilSurveillance).toBe(21);

    const calcSurv60 = calculateCertificationUrgency(
      '2028-01-01',
      ['2026-12-15'],
      baseDate
    );
    expect(calcSurv60.urgency).toBe('SURVEILLANCE_D60');
    expect(calcSurv60.daysUntilSurveillance).toBe(41);
  });

  it('picks the earliest upcoming surveillance date', () => {
    const baseDate = '2026-11-04';
    const calc = calculateCertificationUrgency(
      '2028-01-01',
      ['2025-10-01', '2027-05-10', '2026-12-01'],
      baseDate
    );
    expect(calc.nextSurveillanceDate).toBe('2026-12-01');
    expect(calc.daysUntilSurveillance).toBe(27);
  });

  it('calculates days difference correctly across months and years', () => {
    expect(calculateDaysDifference('2026-11-10', '2026-11-04')).toBe(6);
    expect(calculateDaysDifference('2026-11-04', '2026-11-04')).toBe(0);
    expect(calculateDaysDifference('2026-11-01', '2026-11-04')).toBe(-3);
  });
});
