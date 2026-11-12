import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getAllResources } from '@/server/resources';
import { getDocument } from '@/server/documents';
import { ALL_W4_MODULE_IDS } from './catalog';
import { RESOURCE_MODULES } from './resourceModuleMap';
import { resolveRouteModules } from './routeModuleMap';

describe('routeModuleMap (T2-1 정적 & T2-2)', () => {
  it('T2-1 정적: v2 route.ts 250개 전부 해석된다', () => {
    getDocument('purchase-requisitions');
    const apiV2Dir = path.resolve(process.cwd(), 'src/app/api/v2');
    const routeFiles: string[] = [];

    function collectRoutes(dir: string) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) collectRoutes(full);
        else if (entry.name === 'route.ts') routeFiles.push(full);
      }
    }
    collectRoutes(apiV2Dir);
    expect(routeFiles.length).toBeGreaterThanOrEqual(250);

    const allResources = getAllResources().map((r) => r.name);
    const unmapped: string[] = [];

    for (const file of routeFiles) {
      const rel = path.relative(path.resolve(process.cwd(), 'src/app'), file).replace(/\\/g, '/');
      const basePattern = '/' + rel.replace(/\/route\.ts$/, '');

      let pathsToTest: string[] = [basePattern];

      if (basePattern.includes('[resource]')) {
        pathsToTest = allResources.map((res) => basePattern.replace('[resource]', res));
      } else if (basePattern.includes('[doc]')) {
        pathsToTest = ['purchase-orders', 'purchase-requisitions'].map((doc) =>
          basePattern.replace('[doc]', doc)
        );
      }

      for (const p of pathsToTest) {
        const resolvedPath = p.replace(/\[\w+\]/g, '00000000-0000-4000-8000-000000000001');
        let input: unknown = undefined;
        if (resolvedPath === '/api/v2/imports') input = { target_type: 'party' };
        else if (resolvedPath === '/api/v2/import-presets') input = { target_type: 'item' };
        else if (resolvedPath === '/api/v2/exports') input = { scope: { tables: ['party'] } };

        const res = resolveRouteModules({ pathname: resolvedPath, input });
        if (res.kind === 'unmapped') {
          unmapped.push(resolvedPath);
        }
      }
    }
    expect(unmapped).toEqual([]);
  });

  it('리소스 표 = 등록부', () => {
    const tableKeys = Object.keys(RESOURCE_MODULES).sort();
    const registered = getAllResources().map((r) => r.name).sort();
    expect(tableKeys).toEqual(registered);
    for (const key of tableKeys) {
      expect(ALL_W4_MODULE_IDS).toContain(RESOURCE_MODULES[key]);
    }
  });

  it('T2-2 표에 없는 경로', () => {
    const unmappedPaths = [
      '/api/v2/common/test',
      '/api/v2/test',
      '/api/test',
      '/api/v2/engines/unknown',
      '/api/v2/r/no-such-resource',
      '/api/v2/d/no-such-doc',
    ];
    for (const p of unmappedPaths) {
      expect(resolveRouteModules({ pathname: p })).toEqual({ kind: 'unmapped' });
    }
    expect(
      resolveRouteModules({ pathname: '/api/v2/imports', input: { target_type: 'zzz' } })
    ).toEqual({ kind: 'unmapped' });
    expect(
      resolveRouteModules({ pathname: '/api/v2/exports', input: { scope: { tables: ['party', 'zzz'] } } })
    ).toEqual({ kind: 'unmapped' });
  });

  it('판정 순서', () => {
    expect(
      resolveRouteModules({ declared: 'F', pathname: '/api/v2/inventory/x' })
    ).toEqual({ kind: 'modules', ids: ['F'] });

    expect(resolveRouteModules({ pathname: '/api/v2/r/journal-entries' })).toEqual({
      kind: 'modules',
      ids: ['F'],
    });

    expect(
      resolveRouteModules({ pathname: '/api/v2/d/purchase-orders/00000000-0000-4000-8000-000000000001/confirm' })
    ).toEqual({ kind: 'modules', ids: ['P'] });

    expect(resolveRouteModules({ pathname: '/api/v2/engines/approval/act' })).toEqual({ kind: 'modules', ids: ['A'] });
    expect(resolveRouteModules({ pathname: '/api/v2/engines/payroll/x' })).toEqual({ kind: 'modules', ids: ['H'] });
    expect(resolveRouteModules({ pathname: '/api/v2/engines/mrp/x' })).toEqual({ kind: 'modules', ids: ['N'] });
    expect(resolveRouteModules({ pathname: '/api/v2/engines/vat/x' })).toEqual({ kind: 'modules', ids: ['F'] });
    expect(resolveRouteModules({ pathname: '/api/v2/portal/summary' })).toEqual({ kind: 'modules', ids: ['U'] });
    expect(resolveRouteModules({ pathname: '/api/v2/billing/rights' })).toEqual({ kind: 'modules', ids: ['B'] });
    expect(resolveRouteModules({ pathname: '/api/v2/me/test' })).toEqual({ kind: 'modules', ids: ['C'] });

    expect(
      resolveRouteModules({
        pathname: '/api/v2/exports',
        input: { scope: { tables: ['shipment', 'journal_entry', 'journal_line'] } },
      })
    ).toEqual({ kind: 'modules', ids: ['L', 'F'] });

    expect(resolveRouteModules({ pathname: '/api/v2/exports/company' })).toEqual({ kind: 'modules', ids: ['Z'] });
    expect(resolveRouteModules({ pathname: '/api/v2/import-presets' })).toEqual({ kind: 'modules', ids: ['Z'] });

    expect(
      resolveRouteModules({ pathname: '/api/v2/imports/00000000-0000-4000-8000-000000000001/run' })
    ).toEqual({ kind: 'import_job', jobId: '00000000-0000-4000-8000-000000000001' });

    expect(resolveRouteModules({ pathname: '/api/v2/imports/not-a-uuid/run' })).toEqual({
      kind: 'modules',
      ids: ['C'],
    });
  });
});
