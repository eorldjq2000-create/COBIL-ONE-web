import { describe, it, expect } from 'vitest';
import { pickSentryConfig } from './sentryRuntime';

describe('pickSentryConfig', () => {
  it("should return 'server' when runtime is 'nodejs'", () => {
    expect(pickSentryConfig('nodejs')).toBe('server');
  });

  it("should return 'edge' when runtime is 'edge'", () => {
    expect(pickSentryConfig('edge')).toBe('edge');
  });

  it('should return null when runtime is undefined', () => {
    expect(pickSentryConfig(undefined)).toBeNull();
  });

  it("should return null for unrecognized runtime like 'foo'", () => {
    expect(pickSentryConfig('foo')).toBeNull();
  });
});
