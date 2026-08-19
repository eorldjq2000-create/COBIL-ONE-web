import { describe, it, expect } from 'vitest';
import { generateBackupCode, generateBackupCodes, hashBackupCode } from './mfaBackupCodes';

describe('mfaBackupCodes', () => {
  it('generateBackupCode generates a 10-character string from allowed alphabet', () => {
    const code = generateBackupCode();
    expect(code).toHaveLength(10);
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/);
  });

  it('generateBackupCodes generates specified count of codes', () => {
    const codes = generateBackupCodes(10);
    expect(codes).toHaveLength(10);
    codes.forEach(c => {
      expect(c).toHaveLength(10);
      expect(c).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/);
    });
  });

  it('hashBackupCode hashes code consistently regardless of case and space', () => {
    const code = 'abc234ghjk';
    const hash1 = hashBackupCode(code);
    const hash2 = hashBackupCode(' ABC234GHJK ');
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64); // SHA-256 hex length
  });
});
