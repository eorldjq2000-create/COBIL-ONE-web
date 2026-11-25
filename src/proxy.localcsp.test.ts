import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

describe('buildLocalCsp', () => {
  it('개발 모드에서만 unsafe-eval 을 더한다', async () => {
    const { buildLocalCsp } = await import('@/lib/http/localCsp');
    expect(buildLocalCsp(true)).toContain("'unsafe-eval'");
    expect(buildLocalCsp(false)).not.toContain("'unsafe-eval'");
  });
});

describe('proxy — 로컬 설치판 CSP', () => {
  afterEach(() => {
    delete process.env.COBIL_LOCAL_MODE;
  });

  it('로컬 모드 화면 응답에 외부 송신을 막는 CSP 를 강제한다', async () => {
    process.env.COBIL_LOCAL_MODE = 'true';
    const res = await proxy(new NextRequest('http://localhost:3000/ko/login'));
    const csp = res.headers.get('content-security-policy') ?? 'CSP_HEADER_MISSING';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("connect-src 'self';");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain('https:');
  });

  it('로컬 모드에서도 기사 화면은 nonce CSP 를 그대로 쓴다', async () => {
    process.env.COBIL_LOCAL_MODE = 'true';
    const res = await proxy(new NextRequest('http://localhost:3000/driver'));
    const csp = res.headers.get('content-security-policy') ?? 'CSP_HEADER_MISSING';
    expect(csp).toContain("'nonce-");
  });

  it('클라우드 모드에서는 proxy 가 CSP 를 붙이지 않는다', async () => {
    const res = await proxy(new NextRequest('http://localhost:3000/ko/login'));
    expect(res.headers.get('content-security-policy')).toBeNull();
  });
});
