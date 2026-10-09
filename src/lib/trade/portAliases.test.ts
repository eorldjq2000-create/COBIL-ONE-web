import { describe, it, expect } from 'vitest';
import { normalizePort } from './portAliases';

describe('UN/LOCODE Port Aliases & Normalization', () => {
  it('normalizes common aliases and direct LOCODE to canonical code', () => {
    expect(normalizePort('BUSAN')).toEqual({
      status: 'OK',
      code: 'KRPUS',
      original: 'BUSAN',
    });
    expect(normalizePort('PUSAN')).toEqual({
      status: 'OK',
      code: 'KRPUS',
      original: 'PUSAN',
    });
    expect(normalizePort('Busan, Korea')).toEqual({
      status: 'OK',
      code: 'KRPUS',
      original: 'Busan, Korea',
    });
    expect(normalizePort('KRPUS')).toEqual({
      status: 'OK',
      code: 'KRPUS',
      original: 'KRPUS',
    });
    expect(normalizePort('SHANGHAI')).toEqual({
      status: 'OK',
      code: 'CNSHA',
      original: 'SHANGHAI',
    });
    expect(normalizePort('USLAX')).toEqual({
      status: 'OK',
      code: 'USLAX',
      original: 'USLAX',
    });
  });

  it('marks names not found in the alias table as UNCERTAIN', () => {
    const res1 = normalizePort('Unknown Small Port');
    expect(res1.status).toBe('UNCERTAIN');
    expect(res1.code).toBeUndefined();

    const res2 = normalizePort('Atlantis Harbor, Utopia');
    expect(res2.status).toBe('UNCERTAIN');
  });

  it('rejects invalid code formats that are not 5 uppercase letters/digits', () => {
    // 3 characters code
    expect(normalizePort('KRP').status).toBe('FAILED_CHECK');
    // 6 characters code
    expect(normalizePort('KRPUS1').status).toBe('FAILED_CHECK');
    // Numbers only
    expect(normalizePort('12345').status).toBe('FAILED_CHECK');
    // Code with hyphen
    expect(normalizePort('KR-PUS').status).toBe('FAILED_CHECK');
  });

  it('rejects empty inputs with FAILED_CHECK', () => {
    expect(normalizePort('').status).toBe('FAILED_CHECK');
    expect(normalizePort('   ').status).toBe('FAILED_CHECK');
    expect(normalizePort(null).status).toBe('FAILED_CHECK');
  });
});
