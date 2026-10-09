import { describe, it, expect } from 'vitest';
import { driverClientIp } from './driverClientIp';

describe('driverClientIp', () => {
  it('prefers x-vercel-forwarded-for over x-real-ip', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '203.0.113.10',
      'x-real-ip': '198.51.100.20',
    });
    expect(driverClientIp(headers)).toBe('203.0.113.10');
  });

  it('uses x-real-ip when x-vercel-forwarded-for is missing', () => {
    const headers = new Headers({
      'x-real-ip': '198.51.100.20',
    });
    expect(driverClientIp(headers)).toBe('198.51.100.20');
  });

  it('returns null when only untrusted x-forwarded-for is provided', () => {
    const headers = new Headers({
      'x-forwarded-for': '1.2.3.4',
    });
    expect(driverClientIp(headers)).toBeNull();
  });

  it('returns null when no IP headers are present', () => {
    const headers = new Headers({});
    expect(driverClientIp(headers)).toBeNull();
  });

  it('extracts first IP from comma-separated list', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '1.2.3.4, 5.6.7.8, 9.10.11.12',
    });
    expect(driverClientIp(headers)).toBe('1.2.3.4');
  });

  it('returns null for invalid IP strings like abc', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': 'abc',
    });
    expect(driverClientIp(headers)).toBeNull();
  });

  it('never returns the string "unknown"', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': 'unknown',
    });
    expect(driverClientIp(headers)).toBeNull();
  });

  it('correctly handles valid IPv6 addresses', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '2001:db8::1',
    });
    expect(driverClientIp(headers)).toBe('2001:db8::1');
  });

  it('returns null if empty string is passed in header', () => {
    const headers = new Headers({
      'x-vercel-forwarded-for': '   ',
      'x-real-ip': '',
    });
    expect(driverClientIp(headers)).toBeNull();
  });
});
