import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { CLAIMS, MODULE_COUNT } from './claims';

describe('claims honesty table', () => {
  it('calculates module count from category data', () => {
    expect(MODULE_COUNT).toBeGreaterThanOrEqual(8);
  });

  it('verifies that all evidence paths exist on disk', () => {
    const rootDir = process.cwd();
    for (const claim of CLAIMS) {
      expect(claim.evidencePaths.length).toBeGreaterThan(0);
      for (const relPath of claim.evidencePaths) {
        const fullPath = path.resolve(rootDir, relPath);
        const exists = fs.existsSync(fullPath);
        expect(exists, `Evidence file missing for claim "${claim.id}": ${relPath}`).toBe(true);
      }
    }
  });

  it('contains essential security, trust, and workflow claims', () => {
    const ids = CLAIMS.map((c) => c.id);
    expect(ids).toContain('modules');
    expect(ids).toContain('mfa');
    expect(ids).toContain('audit');
    expect(ids).toContain('isolation');
    expect(ids).toContain('backup');
    expect(ids).toContain('pwa');
    expect(ids).toContain('flow-quotation');
    expect(ids).toContain('flow-order');
    expect(ids).toContain('flow-shipment');
    expect(ids).toContain('flow-tax-invoice');
    expect(ids).toContain('flow-journal');
  });
});
