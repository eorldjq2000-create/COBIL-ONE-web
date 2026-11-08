import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function findServerFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.next') {
        findServerFiles(fullPath, fileList);
      }
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.js')) &&
      !entry.name.endsWith('.d.ts') &&
      !entry.name.includes('.test.') &&
      !entry.name.includes('.spec.')
    ) {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

describe('Static Outbound Enforcement', () => {
  it('src/server 내에서 outbound 모듈 밖에서 직접 fetch( 를 호출하는 파일이 없어야 한다', () => {
    const serverDir = path.resolve(__dirname, '..');
    const outboundDir = path.resolve(__dirname);
    const files = findServerFiles(serverDir);

    const violations: { file: string; line: number; snippet: string }[] = [];

    // fetch( 및 globalThis.fetch( 호출 정규식 (단, 주석이나 타입 정의, 메소드 이름 정의 등 제외)
    const fetchCallRegex = /(?<![a-zA-Z0-9_$])(?:globalThis\.)?fetch\s*\(/;

    for (const file of files) {
      // outbound 디렉터리 내부 파일은 자체적으로 safeFetch 구현을 위해 fetch()를 감싸므로 제외
      if (file.startsWith(outboundDir)) {
        continue;
      }

      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');

      lines.forEach((lineText, idx) => {
        const trimmed = lineText.trim();
        // 주석 무시 (// 또는 *)
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
          return;
        }

        if (fetchCallRegex.test(lineText)) {
          const relPath = path.relative(serverDir, file).replace(/\\/g, '/');
          violations.push({
            file: `src/server/${relPath}`,
            line: idx + 1,
            snippet: trimmed,
          });
        }
      });
    }

    if (violations.length > 0) {
      const errorMsg = violations
        .map((v) => `  ${v.file}:${v.line} -> ${v.snippet}`)
        .join('\n');
      expect.fail(
        `src/server 내부에서 직접 fetch()를 호출하는 파일이 발견되었습니다. src/server/outbound 공용 함수를 사용해야 합니다:\n${errorMsg}`
      );
    }

    expect(violations.length).toBe(0);
  });
});
