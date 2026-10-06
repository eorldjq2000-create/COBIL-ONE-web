import { describe, expect, it } from 'vitest';
import { hasStrictOptInServer } from './serverPermissions';

describe('hasStrictOptInServer', () => {
  it('true → true', () => {
    expect(hasStrictOptInServer({ custom_permissions: { canViewHR: true } }, 'canViewHR')).toBe(true);
  });

  it('"true" → false', () => {
    expect(hasStrictOptInServer({ custom_permissions: { canViewHR: 'true' } }, 'canViewHR')).toBe(false);
  });

  it('1 → false', () => {
    expect(hasStrictOptInServer({ custom_permissions: { canViewHR: 1 } }, 'canViewHR')).toBe(false);
  });

  it('키 없음 → false', () => {
    expect(hasStrictOptInServer({ custom_permissions: {} }, 'canViewHR')).toBe(false);
  });

  it('userData null → false', () => {
    expect(hasStrictOptInServer(null, 'canViewHR')).toBe(false);
  });
});
