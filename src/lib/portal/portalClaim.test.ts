import { describe, expect, it } from 'vitest';
import { isPortalClaim } from './portalClaim';

describe('isPortalClaim (§2-2 판정 함수)', () => {
  it('returns false for null or undefined or primitives', () => {
    expect(isPortalClaim(null)).toBe(false);
    expect(isPortalClaim(undefined)).toBe(false);
    expect(isPortalClaim(0)).toBe(false);
    expect(isPortalClaim('portal')).toBe(false);
    expect(isPortalClaim(true)).toBe(false);
  });

  it('returns false when portal key is absent', () => {
    expect(isPortalClaim({})).toBe(false);
    expect(isPortalClaim({ uid: 'usr-123', email: 'user@example.com' })).toBe(false);
    expect(isPortalClaim({ role: 'admin', session_version: 1 })).toBe(false);
  });

  it('returns true when portal key exists regardless of value', () => {
    expect(isPortalClaim({ portal: true })).toBe(true);
    expect(isPortalClaim({ portal: false })).toBe(true);
    expect(isPortalClaim({ portal: 'true' })).toBe(true);
    expect(isPortalClaim({ portal: 1 })).toBe(true);
    expect(isPortalClaim({ portal: null })).toBe(true);
    expect(isPortalClaim({ portal: undefined })).toBe(true);
    expect(isPortalClaim({ uid: 'usr-123', portal: true })).toBe(true);
  });
});
