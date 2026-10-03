import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

import { modulesForApiPath } from './apiModuleGate';

function hasRouteFile(dir: string): boolean {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (hasRouteFile(full)) return true;
    } else if (entry.isFile() && (entry.name === 'route.ts' || entry.name === 'route.js')) {
      return true;
    }
  }
  return false;
}

function getRouteFiles(dir: string): string[] {
  const result: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...getRouteFiles(full));
    } else if (entry.isFile() && (entry.name === 'route.ts' || entry.name === 'route.js')) {
      result.push(full);
    }
  }
  return result;
}

describe('apiModuleGate coverage', () => {
  it('every 1st-level api folder with route.ts is covered in the table (never null)', () => {
    const apiDir = path.resolve(process.cwd(), 'src/app/api');
    const firstLevelDirs = fs.readdirSync(apiDir, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .filter(d => hasRouteFile(path.join(apiDir, d.name)))
      .map(d => d.name);

    expect(firstLevelDirs.length).toBeGreaterThan(0);

    for (const dirName of firstLevelDirs) {
      const folderPath = path.join(apiDir, dirName);
      const routeFiles = getRouteFiles(folderPath);

      expect(routeFiles.length, `Folder ${dirName} must have route.ts files`).toBeGreaterThan(0);

      for (const routeFile of routeFiles) {
        const relative = path.relative(path.resolve(process.cwd(), 'src/app'), routeFile);
        const normalized = '/' + relative.replace(/\\/g, '/').replace(/\/route\.(ts|js)$/, '');
        const target = modulesForApiPath(normalized);
        expect(target, `Route ${normalized} in folder ${dirName} should not be null`).not.toBeNull();
      }
    }
  }, 120000);

  it('fails when an unmapped api path is tested', () => {
    expect(modulesForApiPath('/api/new-unmapped-module/sub')).toBeNull();
  });
});
