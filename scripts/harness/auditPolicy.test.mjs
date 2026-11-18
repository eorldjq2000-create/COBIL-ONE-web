import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAudit } from './auditPolicy.mjs';

describe('auditPolicy evaluateAudit', () => {
  const defaultBaseline = { critical: 0, high: 0, moderate: 5, low: 0 };
  const validException = {
    ghsa: 'GHSA-vfj7-8cjw-p6xm',
    reason: 'braces test exception',
    expires: '2026-11-03',
  };

  it('Case 1: 예외 GHSA 만 있는 dev high → PASS', () => {
    const full = {
      vulnerabilities: {
        braces: {
          name: 'braces',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }],
        },
        chokidar: {
          name: 'chokidar',
          severity: 'high',
          via: ['braces'],
        },
      },
      metadata: { vulnerabilities: { high: 2, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {},
      metadata: { vulnerabilities: { high: 0, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [validException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, true, 'Case 1 should pass');
    assert.equal(result.counts.high, 0, 'Remaining high count should be 0');
    assert.equal(result.excepted.length, 2, 'Two packages should be excepted');
    assert.deepEqual(
      result.excepted.map((e) => e.pkg).sort(),
      ['braces', 'chokidar'].sort()
    );
  });

  it('Case 2: 같은 GHSA 가 prod 에도 있으면 FAIL', () => {
    const full = {
      vulnerabilities: {
        braces: {
          name: 'braces',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {
        braces: {
          name: 'braces',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [validException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 2 should fail when GHSA also exists in prod');
    assert.equal(result.excepted.length, 0, 'No packages should be excepted');
    assert.ok(
      result.reasons.some((r) => r.includes('운영 의존성(prod)')),
      'Should mention prod failure in reasons'
    );
  });

  it('Case 3: 예외 만료(today > expires) FAIL', () => {
    const expiredException = {
      ghsa: 'GHSA-vfj7-8cjw-p6xm',
      reason: 'braces test exception',
      expires: '2026-10-01',
    };
    const full = {
      vulnerabilities: {
        braces: {
          name: 'braces',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {},
      metadata: { vulnerabilities: { high: 0, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [expiredException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 3 should fail when exception is expired');
    assert.ok(
      result.reasons.some((r) => r.includes('만료')),
      'Should report expiration in reasons'
    );
  });

  it('Case 4: 예외에 없는 새 high FAIL', () => {
    const full = {
      vulnerabilities: {
        'new-unapproved-pkg': {
          name: 'new-unapproved-pkg',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-xxxx-yyyy-zzzz', severity: 'high' }],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {},
      metadata: { vulnerabilities: { high: 0, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [validException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 4 should fail on unapproved high vulnerability');
    assert.equal(result.counts.high, 1, 'High count should remain 1');
  });

  it('Case 5: 필드 누락 예외 FAIL', () => {
    const invalidException = {
      ghsa: 'GHSA-vfj7-8cjw-p6xm',
      // missing reason and expires
    };
    const full = {
      vulnerabilities: {
        braces: {
          name: 'braces',
          severity: 'high',
          via: [{ url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' }],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {},
      metadata: { vulnerabilities: { high: 0, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [invalidException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 5 should fail on missing fields in exception');
    assert.ok(
      result.reasons.some((r) => r.includes('누락')),
      'Should report missing fields in reasons'
    );
  });

  it('Case 6: 한 패키지에 예외 GHSA + 다른 GHSA 섞이면 FAIL', () => {
    const full = {
      vulnerabilities: {
        'mixed-pkg': {
          name: 'mixed-pkg',
          severity: 'high',
          via: [
            { url: 'https://github.com/advisories/GHSA-vfj7-8cjw-p6xm', severity: 'high' },
            { url: 'https://github.com/advisories/GHSA-unapproved-9999', severity: 'high' },
          ],
        },
      },
      metadata: { vulnerabilities: { high: 1, critical: 0, moderate: 0, low: 0 } },
    };
    const prod = {
      vulnerabilities: {},
      metadata: { vulnerabilities: { high: 0, critical: 0, moderate: 0, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [validException],
      today: '2026-10-03',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 6 should fail when mixed with unapproved GHSA');
    assert.equal(result.counts.high, 1, 'High count should remain 1');
    assert.equal(result.excepted.length, 0, 'Package should not be excepted');
    assert.ok(
      result.reasons.some((r) => r.includes('GHSA-unapproved-9999') || r.includes('허용되지 않은')),
      'Should report unapproved GHSA in reasons'
    );
  });

  const FC5Q = 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf';
  const chainVulns = () => ({
    picomatch: { name: 'picomatch', severity: 'high', via: [{ url: FC5Q, severity: 'high', range: '<=4.0.7' }] },
    '@rollup/pluginutils': { name: '@rollup/pluginutils', severity: 'high', via: ['picomatch'] },
    '@rollup/plugin-commonjs': { name: '@rollup/plugin-commonjs', severity: 'high', via: ['@rollup/pluginutils', 'picomatch'] },
    '@sentry/nextjs': { name: '@sentry/nextjs', severity: 'high', via: ['@rollup/plugin-commonjs', '@sentry/bundler-plugins'] },
    '@sentry/bundler-plugins': { name: '@sentry/bundler-plugins', severity: 'moderate', via: [{ url: 'https://github.com/advisories/GHSA-3g3m-2fjr-6pw4', severity: 'moderate' }] },
  });
  const buildOnlyEx = {
    ghsa: 'GHSA-fc5q-39xc-vjpf',
    reason: 'test',
    expires: '2026-12-31',
    scope: 'build-only',
    allowedPackages: ['picomatch', '@rollup/pluginutils', '@rollup/plugin-commonjs', '@sentry/nextjs'],
  };

  it('Case 7: 빌드 전용 예외, 허용 패키지 4개 안 → PASS', () => {
    const full = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };
    const prod = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [buildOnlyEx],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, true, 'Case 7 should pass');
    assert.equal(result.counts.high, 0, 'High count should be 0');
    assert.deepEqual(
      result.excepted.map((e) => e.pkg).sort(),
      ['picomatch', '@rollup/pluginutils', '@rollup/plugin-commonjs', '@sentry/nextjs'].sort()
    );
  });

  it('Case 8: 허용 밖 패키지가 같은 GHSA 를 운영에 들고 오면 FAIL', () => {
    const vFull = chainVulns();
    vFull.foo = { name: 'foo', severity: 'high', via: ['picomatch'] };
    const full = {
      vulnerabilities: vFull,
      metadata: { vulnerabilities: { critical: 0, high: 5, moderate: 1, low: 0 } },
    };
    const vProd = chainVulns();
    vProd.foo = { name: 'foo', severity: 'high', via: ['picomatch'] };
    const prod = {
      vulnerabilities: vProd,
      metadata: { vulnerabilities: { critical: 0, high: 5, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [buildOnlyEx],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 8 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('foo') && r.includes('allowedPackages')),
      'Should mention foo and allowedPackages in reasons'
    );
  });

  it('Case 9: 다른 운영 high 는 그대로 FAIL', () => {
    const vFull = chainVulns();
    vFull.bar = {
      name: 'bar',
      severity: 'high',
      via: [{ url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc', severity: 'high' }],
    };
    const full = {
      vulnerabilities: vFull,
      metadata: { vulnerabilities: { critical: 0, high: 5, moderate: 1, low: 0 } },
    };
    const vProd = chainVulns();
    vProd.bar = {
      name: 'bar',
      severity: 'high',
      via: [{ url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc', severity: 'high' }],
    };
    const prod = {
      vulnerabilities: vProd,
      metadata: { vulnerabilities: { critical: 0, high: 5, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [buildOnlyEx],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 9 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('운영 의존성(prod)')),
      'Should mention prod failure in reasons'
    );
  });

  it('Case 10: build-only 인데 allowedPackages 없음 → FAIL', () => {
    const full = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };
    const prod = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [{ ...buildOnlyEx, allowedPackages: undefined }],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 10 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('allowedPackages')),
      'Should mention allowedPackages in reasons'
    );
  });

  it('Case 11: build-only 만료일이 기준일+92일 초과 → FAIL', () => {
    const full = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };
    const prod = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [{ ...buildOnlyEx, expires: '2027-03-01' }],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 11 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('92일')),
      'Should mention 92일 in reasons'
    );
  });

  it('Case 12: scope 값이 build-only 가 아니면 FAIL', () => {
    const full = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };
    const prod = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [{ ...buildOnlyEx, scope: 'prod' }],
      today: '2026-11-18',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 12 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('scope')),
      'Should mention scope in reasons'
    );
  });

  it('Case 13: build-only 예외도 만료되면 FAIL', () => {
    const full = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };
    const prod = {
      vulnerabilities: chainVulns(),
      metadata: { vulnerabilities: { critical: 0, high: 4, moderate: 1, low: 0 } },
    };

    const result = evaluateAudit({
      full,
      prod,
      exceptions: [buildOnlyEx],
      today: '2027-01-01',
      baseline: defaultBaseline,
    });

    assert.equal(result.ok, false, 'Case 13 should fail');
    assert.ok(
      result.reasons.some((r) => r.includes('만료')),
      'Should mention expiration in reasons'
    );
  });
});
