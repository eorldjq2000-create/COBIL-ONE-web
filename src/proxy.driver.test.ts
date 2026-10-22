import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

describe('proxy driver routing and nonce CSP (§11, SEC-5)', () => {
  it('applies nonce CSP and security headers to /driver and /driver/ without redirect', async () => {
    for (const path of ['/driver', '/driver/']) {
      const req = new NextRequest(`http://localhost:3000${path}`, {
        headers: { 'accept-language': 'en' },
      });
      const res = await proxy(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();

      const csp = res.headers.get('content-security-policy');
      expect(csp).toBeTruthy();
      expect(res.headers.get('content-security-policy-report-only')).toBeNull();
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex');

      const overrideHeaders = res.headers.get('x-middleware-override-headers') || '';
      expect(overrideHeaders).toContain('x-nonce');
      expect(overrideHeaders).toContain('content-security-policy');

      const nonceMatch = csp?.match(/'nonce-([^']+)'/);
      expect(nonceMatch).toBeTruthy();
      const nonce = nonceMatch![1];

      expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
      expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
    }
  });

  it('generates different nonces for consecutive /driver requests', async () => {
    const res1 = await proxy(new NextRequest('http://localhost:3000/driver'));
    const res2 = await proxy(new NextRequest('http://localhost:3000/driver'));

    const nonce1 = res1.headers.get('x-middleware-request-x-nonce');
    const nonce2 = res2.headers.get('x-middleware-request-x-nonce');
    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);
  });

  it('passes through /driver/enter, /driver/api/open, and other subpaths without CSP or redirect even with portal cookie', async () => {
    const portalToken = 'eyJhbGciOiJIUzI1NiJ9.eyJ1aWQiOiJwMSIsInBvcnRhbCI6dHJ1ZX0.sig';
    for (const subpath of ['/driver/enter', '/driver/api/open', '/driver/unknown-route']) {
      const req = new NextRequest(`http://localhost:3000${subpath}`, {
        headers: { cookie: `session=${portalToken}` },
      });
      const res = await proxy(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
      expect(res.headers.get('content-security-policy')).toBeNull();
    }
  });

  describe('regression test suite', () => {
    it('redirects /ko/dashboard to /ko/login when unauthenticated', async () => {
      const req = new NextRequest('http://localhost:3000/ko/dashboard');
      const res = await proxy(req);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('http://localhost:3000/ko/login');
    });

    it('redirects / to default locale /ko', async () => {
      const req = new NextRequest('http://localhost:3000/');
      const res = await proxy(req);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('http://localhost:3000/ko');
    });

    it('passes through /api/x and /_next/x without modification', async () => {
      const apiReq = new NextRequest('http://localhost:3000/api/x');
      const apiRes = await proxy(apiReq);
      expect(apiRes.status).toBe(200);
      expect(apiRes.headers.get('location')).toBeNull();

      const nextReq = new NextRequest('http://localhost:3000/_next/x');
      const nextRes = await proxy(nextReq);
      expect(nextRes.status).toBe(200);
      expect(nextRes.headers.get('location')).toBeNull();
    });

    it('passes through /ko/login with status 200', async () => {
      const req = new NextRequest('http://localhost:3000/ko/login');
      const res = await proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get('location')).toBeNull();
    });

    it('redirects /ko/mobile to /ko/mobile/dashboard', async () => {
      const req = new NextRequest('http://localhost:3000/ko/mobile');
      const res = await proxy(req);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toBe('http://localhost:3000/ko/mobile/dashboard');
    });
  });
});
