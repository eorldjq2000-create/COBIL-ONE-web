import { describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { DOWNLOAD_SCREEN_IDS } from './accessLogScope';

interface ScanViolation {
  file: string;
  line: number;
  error: string;
}

interface ValidCall {
  file: string;
  line: number;
  screenId: string;
}

function getTsFiles(dir: string): string[] {
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        results.push(...getTsFiles(fullPath));
      }
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      entry.name !== 'downloadScreenIds.usage.test.ts'
    ) {
      results.push(fullPath);
    }
  }

  return results;
}

describe('downloadScreenIds.usage', () => {
  const rootDir = path.resolve(__dirname, '../../..');
  const srcDir = path.join(rootDir, 'src');
  const files = getTsFiles(srcDir);

  it('logPiiDownload 호출 검증: 허용 목록 포함, as any 금지, 호출 수 >= 15', () => {
    const allowedSet = new Set<string>(DOWNLOAD_SCREEN_IDS);
    const validCalls: ValidCall[] = [];
    const invalidCalls: ScanViolation[] = [];
    const asAnyViolations: ScanViolation[] = [];

    const callRegex = /\blogPiiDownload\s*\(\s*(['"`])([^'"`\r\n]+)\1/g;
    const asAnyRegex = new RegExp('logPiiDownload' + '\\s+as\\s+any');

    for (const filePath of files) {
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');

      // ⓑ logPiiDownload as any 검사 (0건이어야 함)
      const lines = content.split(/\r?\n/);
      lines.forEach((lineText, idx) => {
        if (asAnyRegex.test(lineText)) {
          asAnyViolations.push({
            file: relPath,
            line: idx + 1,
            error: `금지된 as any 캐스트: ${lineText.trim()}`,
          });
        }
      });

      // ⓐ logPiiDownload 문자열 리터럴 첫 인자 검사
      let match: RegExpExecArray | null;
      while ((match = callRegex.exec(content)) !== null) {
        const screenId = match[2];
        const line = content.slice(0, match.index).split('\n').length;
        if (allowedSet.has(screenId)) {
          validCalls.push({ file: relPath, line, screenId });
        } else {
          invalidCalls.push({
            file: relPath,
            line,
            error: `알 수 없는 screenId '${screenId}' (DOWNLOAD_SCREEN_IDS 에 미등록)`,
          });
        }
      }
    }

    // ⓑ 검증: logPiiDownload as any 0건
    expect(
      asAnyViolations,
      `logPiiDownload as any 위반 발견:\n${asAnyViolations.map((v) => `${v.file}:${v.line}: ${v.error}`).join('\n')}`
    ).toEqual([]);

    // ⓐ 검증: 첫 인자 전부 DOWNLOAD_SCREEN_IDS에 존재
    expect(
      invalidCalls,
      `DOWNLOAD_SCREEN_IDS에 없는 screenId 사용 발견:\n${invalidCalls.map((v) => `${v.file}:${v.line}: ${v.error}`).join('\n')}`
    ).toEqual([]);

    // ⓒ 검증: 찾은 호출 수 ≥ 15
    expect(
      validCalls.length,
      `발견된 logPiiDownload 호출 수(${validCalls.length})가 15건 미만입니다. 빈 검사 방지 실패`
    ).toBeGreaterThanOrEqual(15);
  });
});
