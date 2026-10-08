import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

function findFiles(dir: string, extFilter: RegExp): string[] {
  const results: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') {
        continue;
      }
      results.push(...findFiles(fullPath, extFilter));
    } else if (entry.isFile() && extFilter.test(entry.name)) {
      results.push(fullPath);
    }
  }

  return results;
}

describe('Toast Library Guard', () => {
  it('src 아래 어떤 ts/tsx 파일도 구형 토스트 라이브러리를 import하지 않아야 한다 (sonner 일원화)', () => {
    const srcDir = path.resolve(__dirname, '..');
    const tsFiles = findFiles(srcDir, /\.(ts|tsx)$/);
    const pattern = /from\s+['"]react-hot-toast['"]/;

    const offendingFiles: string[] = [];

    for (const file of tsFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      if (pattern.test(content)) {
        offendingFiles.push(file);
      }
    }

    expect(
      offendingFiles,
      `금지된 토스트 라이브러리 import가 발견되었습니다:\n${offendingFiles.join('\n')}`
    ).toEqual([]);
  }, 30000);
});
