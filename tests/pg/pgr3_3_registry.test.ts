import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getAllResources } from '../../src/server/resources';
import {
  initR3Db,
  cleanupR3Db,
  registerLane,
  parseDomainMap,
  sql,
  R3Env,
} from './fixtures/pgr3_3_seed';
import { makeApi } from './fixtures/pgr3_3_flow';
import { inventorylogisticsResources as lane } from '../../src/server/resources/domains/inventory_logistics';

// REPORT 에 적은 제외 목록: 이 레인이 등록하지 않은 지도 테이블(없음).
const EXCLUDED_TABLES: string[] = [];
// 지도 "- 상태:" 줄과 transitions 가 다른 자원의 예외: PGR121 이 범용 전이에서 뺀 간선(양쪽에서 빼고 비교).
const EDGE_EXCEPTIONS: Record<string, string[]> = {
  shipment: ['SHIPPED>CANCELLED'],
  subcontract_order: ['RECEIVED>CANCELLED'],
  inventory_count: ['COUNTING>APPROVED', 'APPROVED>POSTED'],
};

const SERVER_COLS = [
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by',
  'updated_at', 'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason',
  'row_version', 'status', 'document_no',
];
const HIDDEN_RE =
  /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/;
const HIDDEN_JSON_RE = /raw|payload|pii|personal|snapshot/;

interface Col { name: string; type: string; notNull: boolean; hasDefault: boolean }

describe('PGR3-3 등록 전수 검사', () => {
  let env: R3Env;
  const cols: Record<string, Col[]> = {};
  const checks: Record<string, string[]> = {};

  beforeAll(async () => {
    registerLane();
    env = await initR3Db([]);
    const rows = await sql(
      env,
      `SELECT table_name t, column_name c, data_type d, is_nullable n, column_default df
         FROM information_schema.columns WHERE table_schema = 'app'`
    );
    for (const r of rows)
      (cols[r.t] ??= []).push({
        name: r.c, type: r.d, notNull: r.n === 'NO', hasDefault: r.df !== null,
      });
    const cs = await sql(
      env,
      `SELECT conrelid::regclass::text t, pg_get_constraintdef(oid) d
         FROM pg_constraint WHERE contype = 'c' AND connamespace = 'app'::regnamespace`
    );
    for (const c of cs) (checks[c.t.replace('app.', '')] ??= []).push(c.d);
  });
  afterAll(() => cleanupR3Db(env));

  const colNames = (t: string) => (cols[t] ?? []).map((c) => c.name);
  const statusValues = (t: string, col: string): string[] => {
    for (const d of checks[t] ?? []) {
      const m = new RegExp(`\\(?${col} = ANY \\(ARRAY\\[(.*?)\\]\\)`).exec(d);
      if (m) return [...m[1].matchAll(/'([A-Z_]+)'/g)].map((x) => x[1]);
    }
    return [];
  };

  it('ⓐ 지도 7·8·12절 테이블 집합 = 등록 ∪ 제외, 이름 중복 0, resourceType = table', () => {
    const { tables } = parseDomainMap();
    const reg = getAllResources().filter((d) => lane.includes(d));
    expect(reg).toHaveLength(lane.length);
    expect(new Set(lane.map((d) => d.name)).size).toBe(lane.length);
    expect(new Set(lane.map((d) => d.table)).size).toBe(lane.length);
    for (const d of lane) expect(d.resourceType).toBe(d.table);
    expect([...tables].sort()).toEqual(
      [...lane.map((d) => d.table), ...EXCLUDED_TABLES].sort()
    );
  });

  it('ⓑ 모든 테이블이 실존한다', () => {
    for (const d of lane) expect(colNames(d.table).length, d.table).toBeGreaterThan(0);
  });

  it('ⓒ 스키마 키·목록 열·필터·숨김·상태·문서일 열이 모두 실제 열', () => {
    for (const d of lane) {
      const have = new Set(colNames(d.table));
      const used = [
        ...Object.keys(d.createSchema.shape),
        ...Object.keys(d.updateSchema?.shape ?? {}),
        ...d.listColumns,
        ...(d.filters ?? []),
        ...(d.hiddenColumns ?? []),
        ...(d.statusColumn ? [d.statusColumn] : []),
        ...(d.docDateColumn ? [d.docDateColumn] : []),
      ];
      for (const c of used) expect(have.has(c), `${d.table}.${c}`).toBe(true);
    }
  });

  it('ⓓ createSchema 에 서버 공급 열이 없다', () => {
    for (const d of lane)
      for (const k of Object.keys(d.createSchema.shape))
        expect(SERVER_COLS, `${d.table}.${k}`).not.toContain(k);
  });

  it('ⓔ readOnly 가 아니면 NOT NULL·기본값 없는 열이 createSchema 필수 키에 모두 있다', () => {
    for (const d of lane) {
      if (d.readOnly) continue;
      const required = Object.entries(d.createSchema.shape)
        .filter(([, s]: [string, any]) => !s.safeParse(undefined).success)
        .map(([k]) => k);
      const need = (cols[d.table] ?? [])
        .filter((c) => c.notNull && !c.hasDefault && !SERVER_COLS.includes(c.name))
        .map((c) => c.name);
      for (const c of need) expect(required, `${d.table}.${c}`).toContain(c);
    }
  });

  it('ⓕ transitions 간선 = 지도 "- 상태:" 줄 간선, 모든 상태가 check 제약에 있다', () => {
    const { edges } = parseDomainMap();
    for (const d of lane) {
      const got = new Set(
        Object.entries(d.transitions ?? {}).flatMap(([a, bs]) => bs.map((b) => `${a}>${b}`))
      );
      const want = edges[d.table] ?? new Set<string>();
      const skip = new Set(EDGE_EXCEPTIONS[d.table] ?? []);
      expect([...got].filter((e) => !skip.has(e)).sort(), d.table).toEqual(
        [...want].filter((e) => !skip.has(e)).sort()
      );
      if (!d.transitions) continue;
      const allowed = statusValues(d.table, d.statusColumn ?? 'status');
      for (const e of got)
        for (const s of e.split('>')) expect(allowed, `${d.table} ${s}`).toContain(s);
      if (d.initialStatus) expect(allowed).toContain(d.initialStatus);
    }
  });

  it('ⓖ 모든 자원의 GET 목록이 200', async () => {
    const api = makeApi(env.tokenA, env.seed.companyAId);
    for (const d of lane) {
      const res = await api.list(d.name, { limit: '1' });
      expect(res.status, d.name).toBe(200);
    }
  });

  it('ⓗ 민감 열 이름은 모두 hiddenColumns 에 있다', () => {
    for (const d of lane) {
      const hidden = new Set(d.hiddenColumns ?? []);
      for (const c of cols[d.table] ?? []) {
        const sensitive =
          HIDDEN_RE.test(c.name) || (c.type === 'jsonb' && HIDDEN_JSON_RE.test(c.name));
        if (sensitive) expect(hidden.has(c.name), `${d.table}.${c.name}`).toBe(true);
      }
    }
  });
});
