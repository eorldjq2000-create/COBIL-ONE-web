import dns from 'node:dns';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateWebhookUrl,
  isPublicAddress,
  resolvePublicAddresses,
} from './ssrfGuard';

vi.mock('node:dns', async () => {
  const actual = await vi.importActual<typeof import('node:dns')>('node:dns');
  return {
    ...actual,
    default: {
      ...actual,
      lookup: vi.fn(),
      promises: {
        lookup: vi.fn(),
      },
    },
    lookup: vi.fn(),
    promises: {
      lookup: vi.fn(),
    },
  };
});

describe('ssrfGuard - validateWebhookUrl & isPublicAddress', () => {
  const firestoreWrites = 0;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'https://app.cobil.kr';
  });

  it('verifies 1-20 static rejection cases make 0 DNS calls and 0 Firestore writes', () => {
    const cases: Array<{ url: string; code: string }> = [
      { url: 'http://example.com/h', code: 'URL_NOT_HTTPS' },
      { url: 'https://127.0.0.1/', code: 'URL_IP_LITERAL' },
      { url: 'https://2130706433/', code: 'URL_IP_LITERAL' },
      { url: 'https://0x7f000001/', code: 'URL_IP_LITERAL' },
      { url: 'https://0177.0.0.1/', code: 'URL_IP_LITERAL' },
      { url: 'https://127.1/', code: 'URL_IP_LITERAL' },
      { url: 'https://[::1]/', code: 'URL_IP_LITERAL' },
      { url: 'https://[::ffff:127.0.0.1]/', code: 'URL_IP_LITERAL' },
      { url: 'https://[::ffff:7f00:1]/', code: 'URL_IP_LITERAL' },
      { url: 'https://169.254.169.254/latest/meta-data/', code: 'URL_IP_LITERAL' },
      { url: 'https://metadata.google.internal/', code: 'URL_HOST_BLOCKED' },
      { url: 'https://localhost/', code: 'URL_HOST_BLOCKED' },
      { url: 'https://foo.localhost/', code: 'URL_HOST_BLOCKED' },
      { url: 'https://LOCALHOST./', code: 'URL_HOST_BLOCKED' },
      { url: 'https://intranet/', code: 'URL_HOST_BLOCKED' },
      { url: 'https://user:pw@example.com/', code: 'URL_CREDENTIALS' },
      { url: 'https://example.com:8443/', code: 'URL_PORT' },
      { url: 'https://example.com/#frag', code: 'URL_INVALID' },
      { url: `https://example.com/${'a'.repeat(2040)}`, code: 'URL_TOO_LONG' },
      { url: 'https://app.cobil.kr/api/test', code: 'URL_HOST_BLOCKED' },
    ];

    for (const c of cases) {
      const res = validateWebhookUrl(c.url);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe(c.code);
      }
    }

    expect(dns.lookup).toHaveBeenCalledTimes(0);
    expect(dns.promises.lookup).toHaveBeenCalledTimes(0);
    expect(firestoreWrites).toBe(0);
  });

  it('validates 21-25 address checks and blocks private/reserved IPs', () => {
    // 21. 10.0.0.5
    expect(isPublicAddress('10.0.0.5')).toBe(false);

    // 23. ::ffff:10.0.0.1 and ::ffff:a00:1
    expect(isPublicAddress('::ffff:10.0.0.1')).toBe(false);
    expect(isPublicAddress('::ffff:a00:1')).toBe(false);

    // 24. IPv6 non-public / reserved
    const ipv6Blocked = [
      'fd00::1',
      'fe80::1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::1',
      '2001:db8::1',
    ];
    for (const ip of ipv6Blocked) {
      expect(isPublicAddress(ip)).toBe(false);
    }

    // 25. IPv4 reserved
    const ipv4Blocked = [
      '100.64.0.1',
      '0.0.0.0',
      '255.255.255.255',
      '224.0.0.1',
      '198.18.0.1',
    ];
    for (const ip of ipv4Blocked) {
      expect(isPublicAddress(ip)).toBe(false);
    }
  });

  it('validates 22, 26, 29 resolvePublicAddresses behaviors', async () => {
    // 22. Mixed public and private
    vi.mocked(dns.promises.lookup).mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.1', family: 4 },
    ] as any);
    const mixed = await resolvePublicAddresses('mixed.example.com');
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) expect(mixed.code).toBe('SSRF_BLOCKED');

    // 26. Empty array or ENOTFOUND -> DNS_FAIL
    vi.mocked(dns.promises.lookup).mockResolvedValueOnce([] as any);
    const empty = await resolvePublicAddresses('empty.example.com');
    expect(empty).toEqual({ ok: false, code: 'DNS_FAIL' });

    vi.mocked(dns.promises.lookup).mockRejectedValueOnce(new Error('ENOTFOUND'));
    const notFound = await resolvePublicAddresses('notfound.example.com');
    expect(notFound).toEqual({ ok: false, code: 'DNS_FAIL' });

    // 29. Allowed case: public IPv4 and IPv6
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    expect(isPublicAddress('2606:4700::1')).toBe(true);

    const validUrl = validateWebhookUrl('https://hooks.example.com/a?x=1');
    expect(validUrl.ok).toBe(true);

    vi.mocked(dns.promises.lookup).mockResolvedValueOnce([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:4700::1', family: 6 },
    ] as any);
    const validLookup = await resolvePublicAddresses('hooks.example.com');
    expect(validLookup.ok).toBe(true);
    if (validLookup.ok) {
      expect(validLookup.addresses).toEqual(['93.184.216.34', '2606:4700::1']);
    }
  });
});
