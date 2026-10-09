import { describe, it, expect, vi } from 'vitest';
import { verifyRelayRequest } from '@/lib/scm/edi/relayHmac';
import { assertRelayAllowed, callRelay } from './relayClient';
import { EdiServiceError } from './partnerService';

describe('relayClient', () => {
  const allowedHosts = 'relay.cobil.net, edi.cobil.kr';
  const hmacSecret = 'test-hmac-secret-1234567890123456';

  describe('assertRelayAllowed', () => {
    it('rejects invalid or non-https URLs with 409', () => {
      expect(() => assertRelayAllowed('', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('not-a-url', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('http://relay.cobil.net', allowedHosts)).toThrowError(EdiServiceError);
    });

    it('rejects IP literals and localhost with 409', () => {
      expect(() => assertRelayAllowed('https://10.0.0.5', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('https://127.0.0.1', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('https://[::1]', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('https://localhost', allowedHosts)).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('https://app.localhost', allowedHosts)).toThrowError(EdiServiceError);
    });

    it('rejects when allowed list is empty or host not in list', () => {
      expect(() => assertRelayAllowed('https://relay.cobil.net', '')).toThrowError(EdiServiceError);
      expect(() => assertRelayAllowed('https://other.com', allowedHosts)).toThrowError(EdiServiceError);
    });

    it('accepts valid https URL within allowed hosts', () => {
      expect(() => assertRelayAllowed('https://relay.cobil.net/v1/test', allowedHosts)).not.toThrow();
      expect(() => assertRelayAllowed('https://EDI.COBIL.KR', allowedHosts)).not.toThrow();
    });
  });

  describe('callRelay', () => {
    it('signs request properly and verifies with verifyRelayRequest', async () => {
      let capturedHeaders: HeadersInit | undefined;
      let capturedBody: string | undefined;

      const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
        capturedHeaders = init?.headers;
        capturedBody = init?.body as string;
        return new Response(JSON.stringify({ ok: true, code: 'OK' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      const nowMs = 1700000000000;
      const res = await callRelay('/v1/test', { conn: { host: 'sftp.example.com' } }, {
        relayUrl: 'https://relay.cobil.net',
        hmacSecret,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetch as any,
        nowMs,
      });

      expect(res.ok).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const headers = capturedHeaders as Record<string, string>;
      expect(headers['X-Relay-Nonce']).toMatch(/^[0-9a-f]{32}$/);
      expect(headers['X-Relay-Timestamp']).toBe(String(nowMs));
      expect(headers['X-Relay-Signature']).toBeTruthy();

      const verifyRes = verifyRelayRequest(hmacSecret, headers, capturedBody!, nowMs);
      expect(verifyRes.ok).toBe(true);
    });

    it('returns RELAY_UNREACHABLE on 5xx or invalid JSON response', async () => {
      const mockFetch500 = vi.fn(async () => new Response('Internal Server Error', { status: 500 }));
      const res500 = await callRelay('/v1/test', {}, {
        relayUrl: 'https://relay.cobil.net',
        hmacSecret,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetch500 as any,
      });
      expect(res500).toEqual({ ok: false, code: 'RELAY_UNREACHABLE' });

      const mockFetchBadJson = vi.fn(async () => new Response('not json', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }));
      const resBadJson = await callRelay('/v1/test', {}, {
        relayUrl: 'https://relay.cobil.net',
        hmacSecret,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetchBadJson as any,
      });
      expect(resBadJson).toEqual({ ok: false, code: 'RELAY_UNREACHABLE' });
    });

    it('returns RELAY_UNREACHABLE on network error or timeout', async () => {
      const mockFetchErr = vi.fn(async () => {
        throw new Error('fetch network failed');
      });
      const res = await callRelay('/v1/test', {}, {
        relayUrl: 'https://relay.cobil.net',
        hmacSecret,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetchErr as any,
      });
      expect(res).toEqual({ ok: false, code: 'RELAY_UNREACHABLE' });
    });

    it('throws 409 and makes 0 fetch calls when host is not allowed', async () => {
      const mockFetch = vi.fn();
      await expect(callRelay('/v1/test', {}, {
        relayUrl: 'https://attacker.com',
        hmacSecret,
        allowedHostsCsv: allowedHosts,
        fetchFn: mockFetch as any,
      })).rejects.toThrowError(EdiServiceError);
      expect(mockFetch).toHaveBeenCalledTimes(0);
    });
  });
});
