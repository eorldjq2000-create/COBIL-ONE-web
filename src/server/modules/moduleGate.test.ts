import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as checkModule from './checkModule';
import { assertModuleEnabled } from './checkModule';
import { readCompanyModules } from './readModules';
import { getDefaultModuleFlags, ALWAYS_ON_W4_MODULE_IDS, ALL_W4_MODULE_IDS } from './catalog';
import { assertRouteModules } from './assertRouteModules';

describe('moduleGate (가짜 client 단위 시험)', () => {
  let fake: { query: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.restoreAllMocks();
    fake = { query: vi.fn() };
  });

  it('1. 늘 켜짐은 조회 없이 ON', async () => {
    await expect(assertModuleEnabled(fake as any, 'co', 'B', 'POST')).resolves.toBeUndefined();
    expect(fake.query).toHaveBeenCalledTimes(0);
  });

  it('2. 행 없음 = 꺼짐', async () => {
    fake.query.mockResolvedValueOnce({ rows: [] });
    await expect(assertModuleEnabled(fake as any, 'co', 'L', 'GET')).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_DISABLED',
    });
  });

  it('3. enabled=false = 꺼짐', async () => {
    fake.query.mockResolvedValueOnce({ rows: [{ enabled: false, access_mode: 'ON' }] });
    await expect(assertModuleEnabled(fake as any, 'co', 'L', 'GET')).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_DISABLED',
    });
  });

  it('4. READ_ONLY', async () => {
    fake.query.mockResolvedValue({ rows: [{ enabled: true, access_mode: 'READ_ONLY' }] });
    await expect(assertModuleEnabled(fake as any, 'co', 'L', 'GET')).resolves.toBeUndefined();
    await expect(assertModuleEnabled(fake as any, 'co', 'L', 'HEAD')).resolves.toBeUndefined();

    for (const m of ['POST', 'PATCH', 'DELETE']) {
      await expect(assertModuleEnabled(fake as any, 'co', 'L', m)).rejects.toMatchObject({
        status: 403,
        code: 'MODULE_READ_ONLY',
      });
    }
    await expect(assertModuleEnabled(fake as any, 'co', 'L')).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_READ_ONLY',
    });
  });

  it('5. 등록 안 된 키 = 꺼짐', async () => {
    await expect(assertModuleEnabled(fake as any, 'co', 'NOPE', 'GET')).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_DISABLED',
    });
    expect(fake.query).toHaveBeenCalledTimes(0);
  });

  it('6. 표 없음(42P01) = 503', async () => {
    fake.query.mockRejectedValue(Object.assign(new Error('x'), { code: '42P01' }));
    await expect(assertModuleEnabled(fake as any, 'co', 'L', 'GET')).rejects.toMatchObject({
      status: 503,
      code: 'MODULE_STATE_UNAVAILABLE',
    });
    await expect(readCompanyModules(fake as any, 'co')).rejects.toMatchObject({
      status: 503,
      code: 'MODULE_STATE_UNAVAILABLE',
    });
  });

  it('7. readCompanyModules 기본값', async () => {
    fake.query.mockResolvedValueOnce({ rows: [] });
    const flagsEmpty = await readCompanyModules(fake as any, 'co');
    for (const id of ALL_W4_MODULE_IDS) {
      if (ALWAYS_ON_W4_MODULE_IDS.includes(id)) {
        expect(flagsEmpty[id]).toBe(true);
      } else {
        expect(flagsEmpty[id]).toBe(false);
      }
    }

    fake.query.mockResolvedValueOnce({
      rows: [{ module_id: 'f', enabled: true, access_mode: 'READ_ONLY' }],
    });
    const flagsF = await readCompanyModules(fake as any, 'co');
    expect(flagsF['F']).toBe(true);
  });

  it('8. getDefaultModuleFlags', () => {
    const flags = getDefaultModuleFlags();
    for (const id of ALL_W4_MODULE_IDS) {
      if (ALWAYS_ON_W4_MODULE_IDS.includes(id)) {
        expect(flags[id]).toBe(true);
      } else {
        expect(flags[id]).toBe(false);
      }
    }
    expect(ALWAYS_ON_W4_MODULE_IDS).toEqual(['C', 'B', 'Z', 'X', 'AD']);
  });

  it('9. assertRouteModules import_job', async () => {
    const spy = vi.spyOn(checkModule, 'assertModuleEnabled').mockResolvedValue(undefined);

    fake.query.mockResolvedValueOnce({ rows: [{ target_type: 'journal_entry' }] });
    const req1 = new Request('http://localhost/api/v2/imports/00000000-0000-4000-8000-000000000001/run', {
      method: 'POST',
    });
    await assertRouteModules(fake as any, 'co', { req: req1, input: {} });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(fake, 'co', 'F', 'POST');

    spy.mockClear();
    fake.query.mockResolvedValueOnce({ rows: [] });
    const req2 = new Request('http://localhost/api/v2/imports/00000000-0000-4000-8000-000000000001/run', {
      method: 'POST',
    });
    await assertRouteModules(fake as any, 'co', { req: req2, input: {} });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(fake, 'co', 'C', 'POST');

    spy.mockClear();
    fake.query.mockResolvedValueOnce({ rows: [{ target_type: 'zzz' }] });
    const req3 = new Request('http://localhost/api/v2/imports/00000000-0000-4000-8000-000000000001/run', {
      method: 'POST',
    });
    await expect(assertRouteModules(fake as any, 'co', { req: req3, input: {} })).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_UNMAPPED',
    });
    expect(spy).toHaveBeenCalledTimes(0);
  });

  it('10. assertRouteModules 표 없음', async () => {
    const spy = vi.spyOn(checkModule, 'assertModuleEnabled').mockResolvedValue(undefined);
    const req = new Request('http://localhost/api/v2/common/x', { method: 'GET' });
    await expect(assertRouteModules(fake as any, 'co', { req, input: {} })).rejects.toMatchObject({
      status: 403,
      code: 'MODULE_UNMAPPED',
    });
    expect(spy).toHaveBeenCalledTimes(0);
  });
});
