import { describe, it, expect } from 'vitest';
import { PERMISSIONS_POLICY } from './permissionsPolicy.mjs';

describe('PERMISSIONS_POLICY', () => {
  it('should allow in-use browser features with (self)', () => {
    expect(PERMISSIONS_POLICY).toContain('camera=(self)');
    expect(PERMISSIONS_POLICY).toContain('geolocation=()');
    expect(PERMISSIONS_POLICY).toContain('microphone=(self)');
    expect(PERMISSIONS_POLICY).toContain('payment=(self)');
  });

  it('should disable unused sensitive browser features with ()', () => {
    const disabledFeatures = [
      'usb=()',
      'bluetooth=()',
      'serial=()',
      'hid=()',
      'magnetometer=()',
      'gyroscope=()',
      'accelerometer=()',
    ];

    for (const feature of disabledFeatures) {
      expect(PERMISSIONS_POLICY).toContain(feature);
    }

    expect(PERMISSIONS_POLICY).not.toContain('interest-cohort');
  });

  it('should follow valid Permissions-Policy syntax (comma-separated directives)', () => {
    const directives = PERMISSIONS_POLICY.split(', ');
    expect(directives.length).toBeGreaterThan(0);

    const directiveRegex = /^[a-z-]+=\((self)?\)$/;
    for (const directive of directives) {
      expect(directive).toMatch(directiveRegex);
    }
  });
});
