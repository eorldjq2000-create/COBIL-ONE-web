import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Zero Firebase Rule in src/server & src/app/api/v2', () => {
  function getFiles(dir: string): string[] {
    let results: string[] = [];
    if (!fs.existsSync(dir)) return results;
    const list = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of list) {
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        results = results.concat(getFiles(fullPath));
      } else if (item.name.endsWith('.ts') || item.name.endsWith('.js') || item.name.endsWith('.tsx')) {
        results.push(fullPath);
      }
    }
    return results;
  }

  it('src/server와 src/app/api/v2 경로에 firebase 관련 import가 0건이어야 한다', () => {
    const rootDir = process.cwd();
    const serverFiles = getFiles(path.join(rootDir, 'src/server'));
    const apiV2Files = getFiles(path.join(rootDir, 'src/app/api/v2'));
    const allFiles = [...serverFiles, ...apiV2Files];

    expect(allFiles.length).toBeGreaterThan(0);

    const violations: { file: string; line: string }[] = [];
    const forbiddenPatterns = [
      /from\s+['"]firebase['"]/i,
      /from\s+['"]firebase\//i,
      /from\s+['"]firebase-admin['"]/i,
      /from\s+['"]firebase-admin\//i,
      /from\s+['"]@\/lib\/firebase/i,
      /require\(['"]firebase/i,
    ];

    for (const file of allFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        for (const pattern of forbiddenPatterns) {
          if (pattern.test(line)) {
            violations.push({
              file: path.relative(rootDir, file),
              line: `L${idx + 1}: ${line.trim()}`,
            });
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
