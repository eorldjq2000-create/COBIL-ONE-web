import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { registerResources } from '@/server/resources';
import { HttpError } from '@/server/http/errors';
import { resolveRouteModules } from './routeModuleMap';
import { assertRouteModules } from './assertRouteModules';

describe('routeModuleMap registered resources & imports target 400 (PGR72-GATEFIX)', () => {
  it('R1: registered resource with module returns module', () => {
    registerResources([
      {
        name: 'pgr72-reg-mod',
        table: 'party',
        resourceType: 'party',
        module: 'I',
        createSchema: z.object({}),
        listColumns: [],
      },
    ]);
    expect(resolveRouteModules({ pathname: '/api/v2/r/pgr72-reg-mod' })).toEqual({
      kind: 'modules',
      ids: ['I'],
    });
  });

  it('R2: registered resource without module returns unmapped', () => {
    registerResources([
      {
        name: 'pgr72-reg-nomod',
        table: 'party',
        resourceType: 'party',
        createSchema: z.object({}),
        listColumns: [],
      },
    ]);
    expect(resolveRouteModules({ pathname: '/api/v2/r/pgr72-reg-nomod' })).toEqual({
      kind: 'unmapped',
    });
  });

  it('R3: table map takes precedence', () => {
    expect(resolveRouteModules({ pathname: '/api/v2/r/journal-entries' })).toEqual({
      kind: 'modules',
      ids: ['F'],
    });
  });

  it('A1: assertRouteModules converts unmapped imports invalid target_type to 400', async () => {
    const p = assertRouteModules({} as any, '00000000-0000-4000-8000-000000000001', {
      req: new Request('http://localhost/api/v2/imports', { method: 'POST' }),
      input: { target_type: 'unknown' },
    });
    await expect(p).rejects.toBeInstanceOf(HttpError);
    await expect(p).rejects.toMatchObject({ status: 400, code: 'INVALID_TARGET_TYPE' });
  });

  it('A2: import-presets keeps 403 MODULE_UNMAPPED', async () => {
    await expect(
      assertRouteModules({} as any, '00000000-0000-4000-8000-000000000001', {
        req: new Request('http://localhost/api/v2/import-presets', { method: 'POST' }),
        input: { target_type: 'unknown' },
      })
    ).rejects.toMatchObject({ status: 403, code: 'MODULE_UNMAPPED' });
  });

  it('A3: other unmapped route keeps 403 MODULE_UNMAPPED', async () => {
    await expect(
      assertRouteModules({} as any, '00000000-0000-4000-8000-000000000001', {
        req: new Request('http://localhost/api/v2/no-such', { method: 'GET' }),
        input: {},
      })
    ).rejects.toMatchObject({ status: 403, code: 'MODULE_UNMAPPED' });
  });
});
