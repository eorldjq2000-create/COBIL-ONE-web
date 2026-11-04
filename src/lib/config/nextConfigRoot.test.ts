import path from 'node:path';
import { describe, it, expect } from 'vitest';
import nextConfig from '../../../next.config';

describe('nextConfig turbopack.root regression guard (SEC-5R)', () => {
  it('does not point turbopack.root outside the repository root', () => {
    const cfg = nextConfig as { turbopack?: { root?: string } };
    const root = cfg?.turbopack?.root;
    if (root !== undefined) {
      const repoRoot = path.resolve(process.cwd());
      const resolvedRoot = path.resolve(root);
      const rel = path.relative(repoRoot, resolvedRoot);
      expect(rel.startsWith('..')).toBe(false);
    } else {
      expect(root).toBeUndefined();
    }
  });
});
