import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('hqLiteralGuard', () => {
  const HQ_LITERAL_REGEX = /[!=]==?\s*['"](HQ|본사)['"]/;

  function getSourceFiles(dir: string): string[] {
    const results: string[] = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.next') {
          results.push(...getSourceFiles(fullPath));
        }
      } else if (
        (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
        !entry.name.endsWith('.test.ts') &&
        !entry.name.endsWith('.test.tsx') &&
        entry.name !== 'isHqBranch.ts'
      ) {
        results.push(fullPath);
      }
    }
    return results;
  }

  it('guarantees no direct literal equality comparisons with HQ or 본사 exist in src (except role check)', () => {
    const srcDir = path.resolve(__dirname, '../..');
    const files = getSourceFiles(srcDir);

    const violations: { file: string; line: number; text: string }[] = [];

    for (const filePath of files) {
      const normalizedPath = filePath.replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');

      lines.forEach((lineText, idx) => {
        if (HQ_LITERAL_REGEX.test(lineText)) {
          // Explicit exception: trade quotations route role check (not a branch check)
          const isQuotationRoleException =
            normalizedPath.endsWith('src/app/api/trade/quotations/route.ts') &&
            lineText.includes("authResult.userData.role === 'HQ'");

          if (!isQuotationRoleException) {
            violations.push({
              file: normalizedPath,
              line: idx + 1,
              text: lineText.trim(),
            });
          }
        }
      });
    }

    expect(violations).toEqual([]);
  }, 120000);
});
