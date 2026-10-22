import { describe, it, expect } from 'vitest';
import { newNonce, buildDriverCsp, classifyDriverPath } from './driverCsp';

describe('driverCsp', () => {
  it('builds exact expected CSP string with given nonce', () => {
    const csp = buildDriverCsp('AbC=');
    expect(csp).toBe(
      "default-src 'self'; script-src 'self' 'nonce-AbC=' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    );
  });

  it('ensures script-src has no unsafe-inline, unsafe-eval, or http external sources', () => {
    const csp = buildDriverCsp('test-nonce');
    const directives = csp.split(';').map((d) => d.trim());
    const scriptSrc = directives.find((d) => d.startsWith('script-src'));

    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(scriptSrc).not.toContain('unsafe-eval');
    expect(scriptSrc).not.toContain('http');
  });

  it('asserts connect-src, frame-ancestors, object-src security restrictions', () => {
    const csp = buildDriverCsp('test-nonce');
    const directives = csp.split(';').map((d) => d.trim());

    expect(directives).toContain("connect-src 'self'");
    expect(directives).toContain("frame-ancestors 'none'");
    expect(directives).toContain("object-src 'none'");
  });

  it('generates 100 distinct nonces of 16 decoded bytes each', () => {
    const nonces = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const nonce = newNonce();
      nonces.add(nonce);
      const decoded = atob(nonce);
      expect(decoded.length).toBe(16);
    }
    expect(nonces.size).toBe(100);
  });

  it('classifies driver paths according to the specification table', () => {
    const testCases: Array<[string, 'PAGE' | 'PASS' | null]> = [
      ['/driver', 'PAGE'],
      ['/driver/', 'PAGE'],
      ['/driver/enter', 'PASS'],
      ['/driver/api/open', 'PASS'],
      ['/driver/x/y', 'PASS'],
      ['/driverx', null],
      ['/drivers', null],
      ['/ko/driver', null],
      ['/', null],
      ['', null],
      ['/Driver', null],
    ];

    for (const [path, expected] of testCases) {
      expect(classifyDriverPath(path)).toBe(expected);
    }
  });
});
