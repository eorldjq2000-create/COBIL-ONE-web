import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  initPg32,
  withAdmin,
  api,
  salespurchaseResources as defs,
  Pg32Env,
} from './fixtures/pgr3_2_seed';
import { getResource } from '../../src/server/resources';

const MAP = fs.readFileSync(
  path.resolve(__dirname, '../../docs/design/pg-rebuild/01_domain_map.md'),
  'utf8'
);

// REPORT 에 적은 제외 목록(없음). 지도와 간선이 다른 표의 예외: PGR121 이 늦은 취소 간선을 뺀 수주·발주(값은 정렬된 전체 간선)
const EXCLUDED_TABLES: string[] = [];
const EDGE_EXCEPTIONS: Record<string, string[]> = {
  purchase_order: ['DRAFT>ISSUED', 'ISSUED>PARTIALLY_RECEIVED', 'PARTIALLY_RECEIVED>RECEIVED'],
  sales_order: ['APPROVED>PARTIALLY_FULFILLED', 'DRAFT>APPROVED', 'PARTIALLY_FULFILLED>FULFILLED'],
  sample_request: ['DRAFT>REQUESTED', 'REQUESTED>SHIPPED', 'RETURNED>CLOSED', 'SHIPPED>CLOSED', 'SHIPPED>RETURNED'],
};
// 읽기 전용으로 둔 표(REPORT 와 같아야 한다)
const READ_ONLY = [
  'sales_order_line',
  'sales_fulfillment_link',
  'sales_return_line',
  'purchase_requisition_line',
  'purchase_order_line',
  'purchase_match',
  'landed_cost_allocation',
];
const LABELS: Record<string, string> = {
  견적: 'sales_quotation',
  수주: 'sales_order',
  반품: 'sales_return',
  발주추천: 'purchase_recommendation_queue',
  요청: 'purchase_requisition',
  발주: 'purchase_order',
  입고: 'goods_receipt',
  무역문서: 'trade_document',
  수입선적: 'import_shipment',
  샘플요청: 'sample_request',
};
const SERVER_COLS = [
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by',
  'updated_at', 'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason',
  'row_version', 'status', 'document_no',
];
const HIDDEN_RE =
  /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/i;
const HIDDEN_JSON_RE = /raw|payload|pii|personal|snapshot/i;

function section(n: number): string[] {
  const s = MAP.split(/\r?\n## /).find((x) => x.startsWith(`${n}. `));
  if (!s) throw new Error(`도메인 지도 ${n}절 없음`);
  return s.split(/\r?\n/);
}
function mapTables(): string[] {
  return [5, 6, 19].flatMap((n) => {
    const line = section(n).find((l) => l.startsWith('- 테이블:'))!;
    return [...line.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
  });
}
function mapEdges(): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  for (const n of [5, 6, 19]) {
    const line = section(n).find((l) => l.startsWith('- 상태:'))!;
    for (const entry of line.slice('- 상태:'.length).split(';')) {
      const m = entry.match(/^\s*(\S+)\s+`([^`]+)`/);
      if (!m) continue;
      const table = LABELS[m[1]];
      if (!table) throw new Error(`상태 줄 라벨 매핑 없음: ${m[1]}`);
      const groups = m[2].split('→').map((g) => g.trim().split('/'));
      const set = (out[table] ??= new Set());
      for (let i = 0; i + 1 < groups.length; i++)
        for (const a of groups[i]) for (const b of groups[i + 1]) set.add(`${a}>${b}`);
    }
  }
  return out;
}
const edgesOf = (t?: Record<string, readonly string[]>) =>
  new Set(Object.entries(t ?? {}).flatMap(([a, bs]) => bs.map((b) => `${a}>${b}`)));
const sorted = (s: Iterable<string>) => [...s].sort();

describe('PGR3-2: 영업·구매·무역 등록 전수 검사', () => {
  let env: Pg32Env;
  const cols: Record<string, Record<string, any>> = {};
  const checks: Record<string, string[]> = {};

  beforeAll(async () => {
    env = await initPg32('r2_reg');
    await withAdmin(env, async (c) => {
      const r = await c.query(
        `SELECT table_name, column_name, data_type, is_nullable, column_default
           FROM information_schema.columns WHERE table_schema = 'app' AND table_name = ANY($1)`,
        [defs.map((d) => d.table)]
      );
      for (const x of r.rows) (cols[x.table_name] ??= {})[x.column_name] = x;
      for (const d of defs) {
        const k = await c.query(
          `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
            WHERE conrelid = $1::regclass AND contype = 'c'`,
          [`app.${d.table}`]
        );
        checks[d.table] = k.rows.map((x) => x.def as string);
      }
    });
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('ⓐ 지도 5·6·19절 테이블 = 등록 ∪ 제외, 이름 중복 0, resourceType = table, readOnly 목록 일치', () => {
    const registered = defs.map((d) => d.table);
    expect(sorted(mapTables())).toEqual(sorted([...registered, ...EXCLUDED_TABLES]));
    expect(new Set(defs.map((d) => d.name)).size).toBe(defs.length);
    expect(new Set(registered).size).toBe(registered.length);
    for (const d of defs) {
      expect(d.resourceType).toBe(d.table);
      expect(getResource(d.name)).toBe(d);
    }
    expect(sorted(defs.filter((d) => d.readOnly).map((d) => d.table))).toEqual(sorted(READ_ONLY));
    expect(defs.filter((d) => d.readOnly).every((d) => !d.cancellable && !d.updateSchema)).toBe(true);
  });

  it('ⓑ 테이블 실존, ⓒ 열 이름이 실제 열', () => {
    for (const d of defs) {
      const c = cols[d.table];
      expect(c, `${d.table} 없음`).toBeDefined();
      const names = [
        ...Object.keys(d.createSchema.shape),
        ...Object.keys(d.updateSchema?.shape ?? {}),
        ...d.listColumns,
        ...(d.filters ?? []),
        ...(d.hiddenColumns ?? []),
        ...(d.statusColumn ? [d.statusColumn] : []),
        ...(d.docDateColumn ? [d.docDateColumn] : []),
      ];
      for (const n of names) expect(c[n], `${d.table}.${n}`).toBeDefined();
      expect(d.listColumns.length, d.table).toBeGreaterThanOrEqual(4);
      expect(d.listColumns.length, d.table).toBeLessThanOrEqual(10);
      expect(d.createSchema.def.catchall?.type, `${d.table} strict`).toBe('never');
      if (d.updateSchema) expect(d.updateSchema.def.catchall?.type).toBe('never');
    }
  });

  it('ⓓ createSchema 에 서버 공급 열 없음, ⓔ 필수 열 누락 없음', () => {
    for (const d of defs) {
      const keys = Object.keys(d.createSchema.shape);
      for (const k of keys) expect(SERVER_COLS, `${d.table}.${k}`).not.toContain(k);
      for (const k of Object.keys(d.updateSchema?.shape ?? {})) expect(SERVER_COLS).not.toContain(k);
      if (d.readOnly) continue;
      const required = Object.entries(cols[d.table])
        .filter(([n, c]) => c.is_nullable === 'NO' && c.column_default === null && !SERVER_COLS.includes(n))
        .map(([n]) => n);
      const requiredKeys = keys.filter((k) => !d.createSchema.shape[k].safeParse(undefined).success);
      for (const r of required) expect(requiredKeys, `${d.table}.${r}`).toContain(r);
    }
  });

  it('ⓕ 전이 간선 = 지도 상태 줄, 상태가 check·기본값과 일치, documentType 은 document_no 와 짝', () => {
    const edges = mapEdges();
    for (const d of defs) {
      const want = EDGE_EXCEPTIONS[d.table] ?? sorted(edges[d.table] ?? []);
      expect(sorted(edgesOf(d.transitions)), d.table).toEqual(want);
      const hasStatus = Boolean(cols[d.table].status);
      const states = [
        ...(d.initialStatus ? [d.initialStatus] : []),
        ...Object.entries(d.transitions ?? {}).flat(2),
      ];
      if (!hasStatus) {
        expect(states, `${d.table} 상태 열 없음`).toEqual([]);
        continue;
      }
      const statusCheck = checks[d.table].find((x) => x.includes('status'));
      if (statusCheck) for (const s of states) expect(statusCheck, `${d.table}:${s}`).toContain(`'${s}'`);
      if (d.initialStatus)
        expect(cols[d.table].status.column_default, d.table).toContain(`'${d.initialStatus}'`);
      expect(Boolean(d.documentType), d.table).toBe(Boolean(cols[d.table].document_no));
      if (d.docDateColumn) expect(cols[d.table][d.docDateColumn].data_type).toBe('date');
    }
  });

  it('ⓖ 모든 자원 GET 목록 200', async () => {
    for (const d of defs) {
      const r = await api('GET', d.name, { token: env.tokenA, companyId: env.seed.companyAId });
      expect(r.status, `${d.name} ${JSON.stringify(r.json)}`).toBe(200);
      expect(Array.isArray(r.json.rows)).toBe(true);
    }
  });

  it('ⓗ 민감 이름 열은 모두 hiddenColumns 에 있다', () => {
    for (const d of defs) {
      const hidden = new Set(d.hiddenColumns ?? []);
      for (const [n, c] of Object.entries(cols[d.table])) {
        const sensitive = HIDDEN_RE.test(n) || (c.data_type === 'jsonb' && HIDDEN_JSON_RE.test(n));
        if (sensitive) expect(hidden.has(n), `${d.table}.${n}`).toBe(true);
      }
    }
  });
});
