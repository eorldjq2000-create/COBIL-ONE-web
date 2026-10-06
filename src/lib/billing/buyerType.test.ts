import { describe, it, expect } from 'vitest';
import { parseBuyer, validateBrnChecksum } from './buyerType';

describe('buyerType', () => {
  it('validates BRN checksum', () => {
    // 120-81-47521 (Nexon)
    expect(validateBrnChecksum('1208147521')).toBe(true);
    expect(validateBrnChecksum('1208147522')).toBe(false);
  });

  it('personal is always CONSUMER regardless of input', () => {
    const res = parseBuyer({ role: 'personal' }, { is_business: true, brn: '1208147521' });
    expect(res).toEqual({ type: 'CONSUMER' });
  });

  it('master is CONSUMER by default', () => {
    const res = parseBuyer({ role: 'master' }, {});
    expect(res).toEqual({ type: 'CONSUMER' });
  });

  it('master is BUSINESS if valid BRN provided', () => {
    const res = parseBuyer({ role: 'master' }, { is_business: true, brn: '1208147521' });
    expect(res).toEqual({ type: 'BUSINESS', brn: '1208147521' });
  });

  it('master with invalid BRN throws', () => {
    expect(() => parseBuyer({ role: 'master' }, { is_business: true, brn: '1208147522' })).toThrow('INVALID_BRN');
  });
});
