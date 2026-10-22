import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function resolveModulePath(fromFile: string, specifier: string): string | null {
  let targetPath: string;
  if (specifier.startsWith('@/')) {
    targetPath = path.resolve('src', specifier.slice(2));
  } else if (specifier.startsWith('.')) {
    targetPath = path.resolve(path.dirname(fromFile), specifier);
  } else {
    return null; // External package
  }

  const extensions = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];
  for (const ext of extensions) {
    const candidate = targetPath + ext;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      if (candidate.endsWith('.json') || candidate.endsWith('.css')) return null;
      return candidate;
    }
  }
  return null;
}

function collectDependencyTree(entryFiles: string[]): Set<string> {
  const visited = new Set<string>();
  const queue = [...entryFiles];

  const importRegex = /(?:import|export)\s+(?:[\s\S]*?from\s+)?['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)|require\(['"]([^'"]+)['"]\)/g;

  while (queue.length > 0) {
    const file = queue.shift()!;
    if (visited.has(file)) continue;
    visited.add(file);

    const content = fs.readFileSync(file, 'utf-8');
    let match: RegExpExecArray | null;
    importRegex.lastIndex = 0;
    while ((match = importRegex.exec(content)) !== null) {
      const specifier = match[1] || match[2] || match[3];
      if (!specifier) continue;
      const resolved = resolveModulePath(file, specifier);
      if (resolved && !visited.has(resolved)) {
        queue.push(resolved);
      }
    }
  }

  return visited;
}

describe('Driver Isolation Verification (§4, §9, §11)', () => {
  it('strictly isolates driver routes from external scripts, auth, and root shell dependencies', () => {
    const driverDir = path.resolve('src/app/driver');
    const entryFiles = fs
      .readdirSync(driverDir)
      .filter((name) => (name.endsWith('.ts') || name.endsWith('.tsx')) && !name.includes('.test.') && !name.endsWith('.e2e.mjs'))
      .map((name) => path.join(driverDir, name));

    const dependencyFiles = collectDependencyTree(entryFiles);
    const FORBIDDEN_PATTERNS = [
      'next/script',
      '@next/third-parties',
      'cdn.portone.io',
      'AuthContext',
      'MainLayout',
      "from 'firebase/",
      'from "firebase/',
      '@/lib/firebase',
      'AppRootShell',
    ];

    const violations: string[] = [];
    for (const file of dependencyFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (content.includes(pattern)) {
          violations.push(`${path.relative(process.cwd(), file)} contains forbidden pattern: ${pattern}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('verifies deletion of root layout and self-contained root attributes in driver layout', () => {
    expect(fs.existsSync(path.resolve('src/app/layout.tsx'))).toBe(false);

    const driverLayout = fs.readFileSync(path.resolve('src/app/driver/layout.tsx'), 'utf-8');
    expect(driverLayout).toContain('<html');
    expect(driverLayout).toContain('<body');
  });

  it('verifies [lang]/layout contains PortOne, viewport, html, and body directly', () => {
    const langLayout = fs.readFileSync(path.resolve('src/app/[lang]/layout.tsx'), 'utf-8');
    expect(langLayout).toContain('strategy="beforeInteractive"');
    expect(langLayout).toContain('cdn.portone.io/v2/browser-sdk.js');
    expect(langLayout).toContain('export const viewport');
    expect(langLayout).toContain('<html');
    expect(langLayout).toContain('<body');
  });

  it('verifies existence of all 404 and driver route files', () => {
    expect(fs.existsSync(path.resolve('src/app/global-not-found.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/app/[lang]/not-found.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/app/driver/not-found.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/app/driver/page.tsx'))).toBe(true);
  });

  it('verifies next.config.ts has globalNotFound enabled', () => {
    const nextConfig = fs.readFileSync(path.resolve('next.config.ts'), 'utf-8');
    expect(nextConfig).toContain('globalNotFound: true');
  });

  it('verifies AppRootShell does not include html or next/script', () => {
    const shell = fs.readFileSync(path.resolve('src/components/layout/AppRootShell.tsx'), 'utf-8');
    expect(shell).not.toContain('<html');
    expect(shell).not.toContain('next/script');
  });
});
