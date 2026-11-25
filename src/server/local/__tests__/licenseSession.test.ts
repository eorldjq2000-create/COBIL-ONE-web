import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  LICENSE_TICKET_COOKIE,
  clearLicenseTicket,
  computeDeviceFingerprint,
  issueLicenseTicketCookie,
  licenseConsentsSchema,
  readLicenseTicket,
} from '../licenseSession';

describe('C-LIC1 license session helpers', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv, LICENSE_SERVER_URL: 'http://license.invalid', COBIL_LOCAL_MODE: 'true' }; });
  afterEach(() => { process.env = savedEnv; });

  it('issues a strict HttpOnly 48h ticket cookie from the license login', async () => {
    let url = '';
    let sent: unknown = null;
    const okFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ ok: true, data: { ticket: 'aaa.bbb.ccc' } }), { status: 200 });
    };
    const req = new Request('http://192.168.0.10:3000/api/v2/local-auth');
    const cookie = await issueLicenseTicketCookie(req, 'user-1', [{ type: 'TERMS', version: '2026-10-04' }], okFetch);
    expect(url).toBe('http://license.invalid/api/v1/auth/login');
    expect(sent).toEqual({ userId: 'user-1', deviceFingerprint: computeDeviceFingerprint(), consents: [{ type: 'TERMS', version: '2026-10-04' }] });
    expect(cookie).toBe(`${LICENSE_TICKET_COOKIE}=aaa.bbb.ccc; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800`);
    const secureCookie = await issueLicenseTicketCookie(new Request('https://cobil.local/api/v2/local-auth'), 'user-1', undefined, okFetch);
    expect(secureCookie).toBe(`${LICENSE_TICKET_COOKIE}=aaa.bbb.ccc; Path=/; HttpOnly; SameSite=Strict; Max-Age=172800; Secure`);
  });

  it('returns null instead of a cookie when the license server refuses or is down', async () => {
    const req = new Request('https://cobil.local/api/v2/local-auth');
    const refused = async () => new Response(JSON.stringify({ ok: false, error: { code: 'LICENSE_EXPIRED' } }), { status: 403 });
    const down = async () => { throw new Error('ECONNREFUSED'); };
    expect(await issueLicenseTicketCookie(req, 'user-1', undefined, refused)).toBeNull();
    expect(await issueLicenseTicketCookie(req, 'user-1', undefined, down)).toBeNull();
  });

  it('reads the ticket from header or cookie and clears it with Max-Age=0', () => {
    expect(readLicenseTicket(new Request('http://x/', { headers: { 'x-license-ticket': 'h.t.k' } }))).toBe('h.t.k');
    expect(readLicenseTicket(new Request('http://x/', { headers: { cookie: `a=1; ${LICENSE_TICKET_COOKIE}=c.k.t` } }))).toBe('c.k.t');
    expect(readLicenseTicket(new Request('http://x/'))).toBeUndefined();
    const res = clearLicenseTicket(new Response(null), new Request('https://cobil.local/'));
    expect(res.headers.get('set-cookie')).toBe(`${LICENSE_TICKET_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure`);
  });

  it('fingerprints this PC as a stable sha256 hex and validates consents', () => {
    expect(computeDeviceFingerprint()).toMatch(/^[0-9a-f]{64}$/);
    expect(computeDeviceFingerprint()).toBe(computeDeviceFingerprint());
    expect(licenseConsentsSchema.safeParse([{ type: 'TERMS', version: '2026-10-04' }]).success).toBe(true);
    expect(licenseConsentsSchema.safeParse([{ type: 'terms', version: '1' }]).success).toBe(false);
    expect(licenseConsentsSchema.safeParse([{ type: 'TERMS', version: '1', extra: 1 }]).success).toBe(false);
  });
});
