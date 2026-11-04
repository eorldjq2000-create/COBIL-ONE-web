import assert from 'node:assert/strict';
import { evaluateAudit } from './auditPolicy.mjs';

let describe, it;

if (process.env.VITEST) {
  const v = await import('vitest');
  describe = v.describe;
  it = v.it;
} else {
  const nt = await import('node:test');
  describe = nt.describe;
  it = nt.it;
}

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
});
