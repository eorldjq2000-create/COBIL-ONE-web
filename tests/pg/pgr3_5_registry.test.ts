import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, createTestToken, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { requestResource } from './fixtures/pgr3_5_api';
import { domainMap, excludedTables, transitionExceptions } from './fixtures/pgr3_5_map';
import { qualityfinanceResources as defs } from '../../src/server/resources/domains/quality_finance';

const SERVER_COLUMNS = [
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by', 'updated_at', 'updated_by',
  'cancelled_at', 'cancelled_by', 'cancel_reason', 'row_version', 'status', 'document_no',
];
const SENSITIVE = /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/;
const SENSITIVE_JSON = /raw|payload|pii|personal|snapshot/;

interface Column { name: string; type: string; required: boolean }

describe('PGR3-5: 품질·회계·세무 자원 등록 전수 검사', () => {
  let env: TestEnv;
  let admin: Client;
  const columns = new Map<string, Map<string, Column>>();

  beforeAll(async () => {
    env = await initQualityFinanceDb();
    registerQualityFinance();
    admin = await openQualityFinanceAdmin(env);
    const result = await admin.query(
      `SELECT table_name, column_name, data_type, (is_nullable = 'NO' AND column_default IS NULL) AS required
       FROM information_schema.columns WHERE table_schema = 'app'`
    );
    for (const row of result.rows) {
      const table = columns.get(row.table_name) ?? new Map<string, Column>();
      table.set(row.column_name, { name: row.column_name, type: row.data_type, required: row.required });
      columns.set(row.table_name, table);
    }
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  const cols = (table: string) => columns.get(table) ?? new Map<string, Column>();

  it('도메인 지도 14·15·16절 테이블 = 등록 테이블 + 제외 목록, 이름 중복 0', () => {
    const registered = defs.map((def) => def.table);
    expect(new Set(registered).size).toBe(registered.length);
    expect(new Set(defs.map((def) => def.name)).size).toBe(defs.length);
    expect([...registered, ...excludedTables].sort()).toEqual([...domainMap().tables].sort());
    for (const def of defs) expect(def.resourceType, def.name).toBe(def.table);
  });

  it('테이블 실존, 스키마 키·목록·필터·숨김·상태·문서일 열이 실제 열', () => {
    for (const def of defs) {
      const known = cols(def.table);
      expect(known.size, `${def.table} 테이블`).toBeGreaterThan(0);
      const used = [
        ...Object.keys(def.createSchema.shape),
        ...Object.keys(def.updateSchema?.shape ?? {}),
        ...def.listColumns,
        ...(def.filters ?? []),
        ...(def.hiddenColumns ?? []),
        ...(def.statusColumn ? [def.statusColumn] : []),
        ...(def.docDateColumn ? [def.docDateColumn] : []),
      ];
      for (const column of used) expect(known.has(column), `${def.table}.${column}`).toBe(true);
    }
  });

  it('createSchema 에 서버 공급 열이 없고, 쓰기 가능 자원은 필수 열이 모두 필수 키', () => {
    for (const def of defs) {
      const shape = def.createSchema.shape;
      for (const column of SERVER_COLUMNS) expect(column in shape, `${def.name}.${column}`).toBe(false);
      if (def.readOnly) continue;
      for (const column of cols(def.table).values()) {
        if (!column.required || SERVER_COLUMNS.includes(column.name)) continue;
        expect(column.name in shape, `${def.name} 필수 열 ${column.name}`).toBe(true);
        expect(shape[column.name].safeParse(undefined).success, `${def.name}.${column.name} 필수`).toBe(false);
      }
    }
  });

  it('transitions 간선 = 도메인 지도 상태 줄, 모든 상태가 check 제약에 있음', async () => {
    const { edges } = domainMap();
    for (const def of defs) {
      const actual = Object.entries(def.transitions ?? {})
        .flatMap(([from, targets]) => targets.map((to) => `${from}->${to}`))
        .sort();
      const expected = transitionExceptions[def.table] ??
        (def.table === 'journal_entry' ? [] : edges[def.table] ?? []);
      expect(actual, def.name).toEqual([...expected].sort());
      const states = new Set([...(def.initialStatus ? [def.initialStatus] : []), ...actual.flatMap((edge) => edge.split('->'))]);
      if (states.size === 0) continue;
      const check = await admin.query(
        `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
         WHERE conrelid = $1::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%status%'`,
        [`app."${def.table}"`]
      );
      if (check.rows.length === 0) continue;
      const text = check.rows.map((row) => row.def).join(' ');
      for (const state of states) expect(text, `${def.table} 상태 ${state}`).toContain(`'${state}'`);
    }
  });

  it('모든 자원 GET 목록 200', async () => {
    const token = await createTestToken(env.seed.userAId);
    for (const def of defs) {
      const res = await requestResource(env, { resource: def.name, token });
      expect(res.status, def.name).toBe(200);
      expect(Array.isArray((await res.json()).rows), def.name).toBe(true);
    }
  });

  it('민감 이름 열은 모두 hiddenColumns 에 있다', () => {
    for (const def of defs) {
      for (const column of cols(def.table).values()) {
        const sensitive = SENSITIVE.test(column.name) || (column.type === 'jsonb' && SENSITIVE_JSON.test(column.name));
        if (sensitive) expect(def.hiddenColumns ?? [], `${def.name}.${column.name}`).toContain(column.name);
      }
    }
  });
});
