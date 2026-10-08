import { describe, it, expect } from 'vitest';
import {
  API_KEY_RE,
  generateApiKey,
  parseApiKey,
  hashApiKey,
  hashesEqual,
} from './apiKeyToken';

describe('apiKeyToken', () => {
  it('generateApiKey generates well-formed tokens and properties', () => {
    const generated = generateApiKey();
    expect(generated.keyId).toMatch(/^[0-9a-f]{16}$/);
    expect(generated.token).toMatch(API_KEY_RE);
    expect(generated.token.startsWith(`cbk_${generated.keyId}_`)).toBe(true);
    expect(generated.hash).toBe(hashApiKey(generated.token));
    expect(generated.last4).toBe(generated.token.slice(-4));
    expect(generated.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('parseApiKey extracts keyId correctly from generated tokens', () => {
    const generated = generateApiKey();
    const parsed = parseApiKey(generated.token);
    expect(parsed).toBe(generated.keyId);
  });

  it('parseApiKey returns null for invalid formats', () => {
    expect(parseApiKey(null as unknown as string)).toBeNull();
    expect(parseApiKey(undefined as unknown as string)).toBeNull();
    expect(parseApiKey('')).toBeNull();

    // Wrong prefix
    const hex16 = Buffer.alloc(8, 0xab).toString('hex');
    const secret43 = Buffer.alloc(32, 0xcd).toString('base64url');
    expect(parseApiKey(`invalid_${hex16}_${secret43}`)).toBeNull();

    // KeyId length 15 and 17
    const hex15 = Buffer.alloc(8, 0xab).toString('hex').slice(0, 15);
    const hex17 = Buffer.alloc(9, 0xab).toString('hex').slice(0, 17);
    expect(parseApiKey(`cbk_${hex15}_${secret43}`)).toBeNull();
    expect(parseApiKey(`cbk_${hex17}_${secret43}`)).toBeNull();

    // Uppercase hex in keyId
    const hexUpper = hex16.toUpperCase();
    expect(parseApiKey(`cbk_${hexUpper}_${secret43}`)).toBeNull();

    // Secret length 42 and 44
    const secret42 = secret43.slice(0, 42);
    const secret44 = secret43 + 'x';
    expect(parseApiKey(`cbk_${hex16}_${secret42}`)).toBeNull();
    expect(parseApiKey(`cbk_${hex16}_${secret44}`)).toBeNull();

    // Trailing space / newline
    expect(parseApiKey(`cbk_${hex16}_${secret43} `)).toBeNull();
    expect(parseApiKey(`cbk_${hex16}_${secret43}\n`)).toBeNull();

    // JWT format
    expect(parseApiKey('eyJhbGciOi.eyJzdWIiOi.signature')).toBeNull();
  });

  it('hashApiKey produces deterministic sha256 hex', () => {
    const val1 = Buffer.alloc(16, 0x11).toString('hex');
    const val2 = Buffer.alloc(16, 0x22).toString('hex');
    expect(hashApiKey(val1)).toBe(hashApiKey(val1));
    expect(hashApiKey(val1)).not.toBe(hashApiKey(val2));
    expect(hashApiKey(val1)).toHaveLength(64);
  });

  it('hashesEqual returns true only for matching strings with constant-time check', () => {
    const hash1 = hashApiKey(Buffer.alloc(10, 0xaa).toString('hex'));
    const hash2 = hashApiKey(Buffer.alloc(10, 0xbb).toString('hex'));

    expect(hashesEqual(hash1, hash1)).toBe(true);
    expect(hashesEqual(hash1, hash2)).toBe(false);
    expect(hashesEqual(hash1, hash1.slice(0, 32))).toBe(false);
    expect(hashesEqual(null as unknown as string, hash1)).toBe(false);
    expect(hashesEqual(hash1, undefined as unknown as string)).toBe(false);
  });
});
