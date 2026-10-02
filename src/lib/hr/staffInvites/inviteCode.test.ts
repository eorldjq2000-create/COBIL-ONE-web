import { describe, expect, it } from 'vitest';
import {
  generateInviteCode,
  formatInviteCode,
  normalizeInviteCode,
  hashInviteCode,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
} from './inviteCode';

describe('inviteCode module', () => {
  it('generates a 12-character code using only allowed alphabet', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateInviteCode();
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      for (const char of code) {
        expect(INVITE_CODE_ALPHABET).toContain(char);
      }
      expect(code).not.toMatch(/[01OIoi]/);
    }
  });

  it('formats code as XXXX-XXXX-XXXX', () => {
    expect(formatInviteCode('ABCDEFGHJKL2')).toBe('ABCD-EFGH-JKL2');
    expect(formatInviteCode('abcd-efgh-jkl2')).toBe('ABCD-EFGH-JKL2');
    expect(formatInviteCode('abcd efgh jkl2')).toBe('ABCD-EFGH-JKL2');
  });

  it('normalizes code by stripping hyphens/whitespace and uppercase', () => {
    expect(normalizeInviteCode(' abcd-efgh-jkl2 ')).toBe('ABCDEFGHJKL2');
    expect(normalizeInviteCode('abcd efgh jkl2')).toBe('ABCDEFGHJKL2');
  });

  it('produces identical hash for equivalent formatted codes', () => {
    const hash1 = hashInviteCode('COMP-A', 'ABCD-EFGH-JKL2');
    const hash2 = hashInviteCode('COMP-A', 'abcd efgh jkl2');
    const hash3 = hashInviteCode('comp-a', 'ABCDEFGHJKL2');
    expect(hash1).toBe(hash2);
    expect(hash1).toBe(hash3);
    expect(hash1).toMatch(/^[a-f0-9]{64}$/);
  });

  it('produces different hashes for different companies with same code', () => {
    const hashA = hashInviteCode('COMPANY_A', 'ABCDEFGHJKL2');
    const hashB = hashInviteCode('COMPANY_B', 'ABCDEFGHJKL2');
    expect(hashA).not.toBe(hashB);
  });
});
