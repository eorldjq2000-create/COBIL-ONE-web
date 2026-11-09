import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bankbudgetpayrollResources as resources } from '../../src/server/resources/domains/bank_budget_payroll';
import { registerResources, getResource } from '../../src/server/resources';
import { GET as list } from '../../src/app/api/v2/r/[resource]/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { closeLaneDb, initLaneDb, type LaneEnv } from './fixtures/pgr3_6_env';
import { excludedTables, readDomainMap, transitionExceptions } from './fixtures/pgr3_6_map';

const serverColumns = new Set([
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by',
  'updated_at', 'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason',
  'row_version', 'status', 'document_no',
]);
const sensitive = /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/i;

interface Column {
  column_name: string;
  is_nullable: string;
  column_default: string | null;
  data_type: string;
  numeric_precision: number | null;
  numeric_scale: number | null;
}

describe('PGR3-6 등록 전수 검사', () => {
  let env: LaneEnv;
  beforeAll(async () => {
    registerResources(resources);
    env = await initLaneDb();
  });
  afterAll(async () => { await closeLaneDb(env); });

  it('지도·실제 열·필수 입력·상태·민감 열·25개 실제 목록 API가 일치한다', async () => {
    const map = readDomainMap();
    expect(map.sections).toHaveLength(3);
    expect([...resources.map((def) => def.table), ...excludedTables].sort())
      .toEqual([...map.tables].sort());
    expect(new Set(resources.map((def) => def.name)).size).toBe(resources.length);
    expect(new Set(resources.map((def) => def.table)).size).toBe(resources.length);
    expect(() => registerResources(resources)).not.toThrow();
    for (const def of resources) {
      expect(getResource(def.name)).toBe(def);
      expect(() => registerResources([{ ...def }])).toThrow(/이미 등록된 자원 이름/);
      expect(def.resourceType, def.table).toBe(def.table);
      expect(def.name).toBe(`${def.table.replaceAll('_', '-')}s`);
      const result = await env.admin.query<Column>(
        `SELECT column_name, is_nullable, column_default, data_type,
         numeric_precision, numeric_scale FROM information_schema.columns
         WHERE table_schema = 'app' AND table_name = $1`, [def.table]
      );
      const columns = result.rows;
      const names = columns.map((column) => column.column_name);
      expect(names.length, def.table).toBeGreaterThan(0);
      const createKeys = Object.keys(def.createSchema.shape);
      const updateKeys = Object.keys(def.updateSchema?.shape ?? {});
      const used = [...createKeys, ...updateKeys, ...def.listColumns,
        ...(def.filters ?? []), ...(def.hiddenColumns ?? []),
        ...(def.statusColumn ? [def.statusColumn] : []),
        ...(def.docDateColumn ? [def.docDateColumn] : [])];
      for (const key of used) expect(names, `${def.table}.${key}`).toContain(key);
      expect(createKeys.filter((key) => serverColumns.has(key)), def.table).toEqual([]);
      expect(def.listColumns.length).toBeGreaterThanOrEqual(6);
      expect(def.listColumns.length).toBeLessThanOrEqual(10);
      if (!def.readOnly) {
        for (const column of columns.filter((column) =>
          column.is_nullable === 'NO' && column.column_default === null &&
          !serverColumns.has(column.column_name))) {
          expect(createKeys, def.table).toContain(column.column_name);
          expect(def.createSchema.shape[column.column_name].isOptional()).toBe(false);
        }
      }
      for (const column of columns) {
        const key = column.column_name;
        if (sensitive.test(key) || (column.data_type === 'jsonb' &&
          /raw|payload|pii|personal|snapshot/i.test(key))) {
          expect(def.hiddenColumns, `${def.table}.${key}`).toContain(key);
        }
        if (column.data_type === 'bytea') expect(createKeys).not.toContain(key);
        if (!serverColumns.has(key) && column.data_type !== 'bytea') {
          expect(createKeys, `${def.table}.${key}`).toContain(key);
        }
      }
      expect(def.cancellable).toBe(!def.readOnly);
      const graph = Object.entries(def.transitions ?? {}).flatMap(([from, next]) =>
        next.map((to) => `${from}->${to}`)).sort();
      const expected = transitionExceptions[def.table] ??
        (def.table === 'fixed_asset' ? ['DRAFT->ACTIVE'] : (map.states[def.table]?.edges ?? []));
      expect(graph, def.table).toEqual(expected);
      const status = columns.find((column) =>
        column.column_name === (def.statusColumn ?? 'status'));
      if (status) {
        expect(def.initialStatus, def.table).toBe(status.column_default?.match(/'([^']+)'/)?.[1]);
        expect(def.editableStatuses).toEqual([def.initialStatus]);
      } else {
        expect(def.initialStatus).toBeUndefined();
      }
      if (graph.length) {
        const checks = await env.admin.query<{ definition: string }>(
          `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
           WHERE conrelid = $1::regclass AND contype = 'c'`, [`app.${def.table}`]
        );
        const literals = checks.rows.map((row) => row.definition).join(' ');
        const states = new Set(graph.flatMap((edge) => edge.split('->')));
        for (const state of states) expect(literals, def.table).toContain(`'${state}'`);
        expect(def.initialStatus).toBe(map.states[def.table].initial);
      }
      if (names.includes('document_no')) expect(def.documentType).toMatch(/^[A-Z]+$/);
      else expect(def.documentType).toBeUndefined();
      const response = await list(makeReq({ method: 'GET', url: `/api/v2/r/${def.name}`,
        token: env.token, companyId: env.seed.companyAId }),
      { params: Promise.resolve({ resource: def.name }) });
      expect(response.status, def.name).toBe(200);
      expect((await response.json()).rows).toBeInstanceOf(Array);
    }
  });
});
