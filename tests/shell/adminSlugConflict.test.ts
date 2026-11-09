import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Admin App Dynamic Route Slug Conflict Guard', () => {
  it('apps/admin/src/app 아래 동일 디렉터리에 서로 다른 동적 [슬러그] 폴더가 없어야 한다', () => {
    const adminAppDir = path.resolve(process.cwd(), 'apps/admin/src/app');
    expect(fs.existsSync(adminAppDir)).toBe(true);

    const collisions: Array<{ directory: string; slugs: string[] }> = [];

    function checkDirectory(currentDir: string) {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      const slugDirs: string[] = [];

      for (const entry of entries) {
        if (entry.isDirectory()) {
          const fullPath = path.join(currentDir, entry.name);
          if (entry.name.startsWith('[') && entry.name.endsWith(']')) {
            slugDirs.push(entry.name);
          }
          checkDirectory(fullPath);
        }
      }

      if (slugDirs.length > 1) {
        const uniqueSlugs = [...new Set(slugDirs)];
        if (uniqueSlugs.length > 1) {
          collisions.push({
            directory: path.relative(process.cwd(), currentDir).replace(/\\/g, '/'),
            slugs: uniqueSlugs,
          });
        }
      }
    }

    checkDirectory(adminAppDir);

    expect(collisions).toEqual([]);
  });
});
