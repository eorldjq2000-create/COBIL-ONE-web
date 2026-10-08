import dns from 'node:dns';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { safeLookup } from './ssrfGuard';

vi.mock('node:dns', async () => {
  const actual = await vi.importActual<typeof import('node:dns')>('node:dns');
  return {
    ...actual,
    default: {
      ...actual,
      lookup: vi.fn(),
    },
    lookup: vi.fn(),
  };
});

describe('ssrfLookup - safeLookup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles {all: true} with 2 public addresses', () => {
    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '2606:4700::1', family: 6 },
      ]);
    });

    return new Promise<void>((resolve) => {
      safeLookup('example.com', { all: true }, (err, addresses) => {
        expect(err).toBeNull();
        expect(addresses).toEqual([
          { address: '93.184.216.34', family: 4 },
          { address: '2606:4700::1', family: 6 },
        ]);
        resolve();
      });
    });
  });

  it('handles {all: false} returning first address and family', () => {
    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '2606:4700::1', family: 6 },
      ]);
    });

    return new Promise<void>((resolve) => {
      safeLookup('example.com', { all: false }, (err, addr, family) => {
        expect(err).toBeNull();
        expect(addr).toBe('93.184.216.34');
        expect(family).toBe(4);
        resolve();
      });
    });
  });

  it('filters by {family: 6} when both v4 and v6 are present', () => {
    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '2606:4700::1', family: 6 },
      ]);
    });

    return new Promise<void>((resolve) => {
      safeLookup('example.com', { all: true, family: 6 }, (err, addresses) => {
        expect(err).toBeNull();
        expect(addresses).toEqual([{ address: '2606:4700::1', family: 6 }]);
        resolve();
      });
    });
  });

  it('returns SSRF_BLOCKED error when any address is private', () => {
    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '192.168.1.1', family: 4 },
      ]);
    });

    return new Promise<void>((resolve) => {
      safeLookup('mixed.example.com', { all: true }, (err) => {
        expect(err).toBeDefined();
        expect(err?.code).toBe('SSRF_BLOCKED');
        resolve();
      });
    });
  });

  it('propagates ENOTFOUND error as is', () => {
    const enotfound = new Error('getaddrinfo ENOTFOUND') as NodeJS.ErrnoException;
    enotfound.code = 'ENOTFOUND';

    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(enotfound);
    });

    return new Promise<void>((resolve) => {
      safeLookup('missing.example.com', {}, (err) => {
        expect(err).toBeDefined();
        expect(err?.code).toBe('ENOTFOUND');
        resolve();
      });
    });
  });

  it('blocks DNS rebinding when safeLookup receives private IP at connection time', () => {
    // 27. Rebinding attack: registered as public, resolves to private on safeLookup
    (dns.lookup as any).mockImplementation((_host: string, _opts: any, cb: any) => {
      cb(null, [{ address: '127.0.0.1', family: 4 }]);
    });

    return new Promise<void>((resolve) => {
      safeLookup('rebound.example.com', { all: false }, (err) => {
        expect(err).toBeDefined();
        expect(err?.code).toBe('SSRF_BLOCKED');
        resolve();
      });
    });
  });
});
