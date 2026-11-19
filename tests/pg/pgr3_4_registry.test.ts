import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { cleanupTestDb, adminConfig, makeReq } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, PlanEnv } from './fixtures/pgr3_4_seed';
import { makeTokens } from './fixtures/pgr3_4_flow';
import { productionplanningResources } from '../../src/server/resources/domains/production_planning';
import { GET as getList } from '../../src/app/api/v2/r/[resource]/route';

// REPORT_PGR3-4.md 의 "빠뜨린 테이블" 과 같아야 한다. 현재 없음.
const EXCLUDED_TABLES: string[] = [];
const SERVER_COLUMNS = [
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by', 'updated_at',
  'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason', 'row_version', 'status', 'document_no',
];
const COMMON_COLUMNS = SERVER_COLUMNS.filter((c) => c !== 'status' && c !== 'document_no');
const HIDDEN_NAME = /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/i;
const HIDDEN_JSONB = /raw|payload|pii|personal|snapshot/i;
// 도메인 지도 "- 상태:" 줄의 엔터티 이름 → 이 레인 테이블
const STATE_LABELS: Record<number, Record<string, string[]>> = {
  9: { BOM: ['bom'], 생산오더: ['production_order'], 원가런: ['cost_run'] },
  11: { '계획/런': ['demand_forecast', 'mps_plan', 'mrp_run', 'crp_run'] },
  13: { 자산: ['equipment', 'tooling'], 정비오더: ['maintenance_work_order'] },
};
// 지도 11절 "실패 시 `FAILED` 후 재실행" 은 화살표 표기가 아니라 시험의 예외로 둔다(REPORT 에 근거 기재).
const EXTRA_EDGES: Record<number, string[]> = { 11: ['RUNNING>FAILED', 'FAILED>RUNNING'] };
// 표 단위 예외(값은 정렬된 전체 간선): PGR123 이 생산오더에 PLANNED>IN_PROGRESS 를 더하고 범용 IN_PROGRESS>COMPLETED 를 뺐다(완료는 전용 경로만).
const TABLE_EDGES: Record<string, string[]> = {
  production_order: ['IN_PROGRESS>CANCELLED', 'PLANNED>IN_PROGRESS', 'PLANNED>RELEASED', 'RELEASED>IN_PROGRESS'],
};

const mapText = fs.readFileSync(
  path.resolve(__dirname, '../../docs/design/pg-rebuild/01_domain_map.md'), 'utf8'
);

function section(no: number): string[] {
  const lines = mapText.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^## ${no}\\.`).test(l));
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return end < 0 ? rest : rest.slice(0, end);
}

function mapTables(no: number): string[] {
  const line = section(no).find((l) => l.startsWith('- 테이블:')) ?? '';
  return [...line.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
}

/** "- 상태:" 줄에서 엔터티별 간선("A>B") 집합을 읽는다. */
function mapEdges(no: number): Record<string, Set<string>> {
  const line = (section(no).find((l) => l.startsWith('- 상태:')) ?? '').replace(/^- 상태:/, '');
  const out: Record<string, Set<string>> = {};
  for (const seg of line.split(';')) {
    const label = seg.split('`')[0].replace(/[\s:]/g, '');
    const chain = [...seg.matchAll(/`([^`]*→[^`]*)`/g)][0]?.[1];
    if (!chain) continue;
    const edges = new Set<string>();
    let prev: string[] = [];
    chain.split('→').forEach((part, i) => {
      const cur = part.split('/').map((s) => s.trim());
      if (i > 0) for (const a of prev) for (const b of cur) edges.add(`${a}>${b}`);
      prev = cur;
    });
    out[label] = edges;
  }
  return out;
}

function resEdges(t: Record<string, readonly string[]> | undefined): Set<string> {
  const s = new Set<string>();
  for (const [from, tos] of Object.entries(t ?? {})) for (const to of tos) s.add(`${from}>${to}`);
  return s;
}

describe('PGR3-4 등록 전수 검사', () => {
  let env: PlanEnv;
  let db: Client;
  const cols: Record<string, any[]> = {};
  const checks: Record<string, string> = {};

  beforeAll(async () => {
    env = await initPlanEnv('registry');
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    const c = await db.query(
      `select table_name, column_name, data_type, is_nullable, column_default
         from information_schema.columns where table_schema = 'app'`
    );
    for (const r of c.rows) (cols[r.table_name] ??= []).push(r);
    const k = await db.query(
      `select conrelid::regclass::text as t, pg_get_constraintdef(oid) as d from pg_constraint
        where contype = 'c' and conrelid::regclass::text like 'app.%' and pg_get_constraintdef(oid) like '%status%'`
    );
    for (const r of k.rows) checks[String(r.t).replace('app.', '')] = r.d;
  });
  afterAll(async () => {
    await db?.end();
    await cleanupTestDb(env.testDbName);
  });

  const resByTable = () => new Map(productionplanningResources.map((r) => [r.table, r]));
  const required = (r: (typeof productionplanningResources)[number]) =>
    Object.entries(r.createSchema.shape)
      .filter(([, v]) => !(v as any).safeParse(undefined).success)
      .map(([k]) => k);

  it('ⓐ 9·11·13절 테이블 집합 = 등록 ∪ 제외, 이름 중복 0, resourceType = table', () => {
    const parsed = [...mapTables(9), ...mapTables(11), ...mapTables(13)];
    expect(parsed.length).toBe(25);
    const registered = productionplanningResources.map((r) => r.table);
    expect([...registered, ...EXCLUDED_TABLES].sort()).toEqual([...parsed].sort());
    const names = productionplanningResources.map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(registered).size).toBe(registered.length);
    for (const r of productionplanningResources) expect(r.resourceType).toBe(r.table);
  });

  it('ⓑ 테이블이 실제로 있다', () => {
    for (const r of productionplanningResources) expect(cols[r.table], r.table).toBeDefined();
  });

  it('ⓒ·ⓓ 스키마 키·목록·필터·가림·상태·날짜 열이 실제 열이고 서버 공급 열은 createSchema 에 없다', () => {
    for (const r of productionplanningResources) {
      const have = new Set(cols[r.table].map((c) => c.column_name));
      const all = [
        ...Object.keys(r.createSchema.shape), ...Object.keys(r.updateSchema?.shape ?? {}),
        ...r.listColumns, ...(r.filters ?? []), ...(r.hiddenColumns ?? []),
        ...[r.statusColumn, r.docDateColumn].filter((x): x is string => Boolean(x)),
      ];
      for (const col of all) expect(have.has(col), `${r.table}.${col}`).toBe(true);
      for (const col of SERVER_COLUMNS) {
        expect(col in r.createSchema.shape, `${r.table}.${col} 은 서버가 채운다`).toBe(false);
        expect(col in (r.updateSchema?.shape ?? {}), `${r.table}.${col} 수정 불가`).toBe(false);
      }
      // 화면 목록용 열 6~10개. 열이 적은 테이블은 가릴 열을 뺀 전부.
      const usable = [...have].filter(
        (c) => !COMMON_COLUMNS.includes(c) && !(r.hiddenColumns ?? []).includes(c)
      ).length;
      expect(r.listColumns.length).toBeGreaterThanOrEqual(Math.min(6, usable));
      expect(r.listColumns.length).toBeLessThanOrEqual(10);
    }
  });

  it('ⓔ 쓰기 가능한 자원은 NOT NULL·기본값 없는 열을 createSchema 가 모두 요구한다', () => {
    for (const r of productionplanningResources.filter((x) => !x.readOnly)) {
      const need = cols[r.table]
        .filter((c) => c.is_nullable === 'NO' && !c.column_default && !SERVER_COLUMNS.includes(c.column_name))
        .map((c) => c.column_name);
      const req = required(r);
      for (const col of need) expect(req, `${r.table}.${col}`).toContain(col);
    }
    for (const r of productionplanningResources) expect(r.cancellable === true).toBe(!r.readOnly);
  });

  it('ⓕ 전이 간선 = 도메인 지도 상태 줄, 모든 상태가 check 제약에 있고 초기 상태 = 테이블 기본값', () => {
    const byTable = resByTable();
    const labeled = new Set<string>();
    for (const no of [9, 11, 13]) {
      const edges = mapEdges(no);
      for (const [label, tables] of Object.entries(STATE_LABELS[no])) {
        const want = new Set([...(edges[label] ?? []), ...(EXTRA_EDGES[no] ?? [])]);
        expect(want.size, `지도 ${no}절 ${label}`).toBeGreaterThan(0);
        for (const t of tables) {
          labeled.add(t);
          expect([...resEdges(byTable.get(t)!.transitions)].sort(), t).toEqual([...(TABLE_EDGES[t] ?? want)].sort());
        }
      }
    }
    for (const r of productionplanningResources) {
      if (!labeled.has(r.table)) expect(r.transitions, `${r.table} 은 지도에 전이가 없다`).toBeUndefined();
      const states = new Set([...resEdges(r.transitions)].flatMap((e) => e.split('>')));
      if (checks[r.table]) for (const s of states) expect(checks[r.table], `${r.table} ${s}`).toContain(`'${s}'`);
      if (r.initialStatus) {
        const def = cols[r.table].find((c) => c.column_name === (r.statusColumn ?? 'status'))?.column_default;
        expect(def, r.table).toContain(`'${r.initialStatus}'`);
        expect(r.editableStatuses).toEqual([r.initialStatus]);
      }
    }
  });

  it('ⓖ 모든 자원 GET 목록이 200', async () => {
    const t = (await makeTokens(env)).tokenA;
    for (const r of productionplanningResources) {
      const res = await getList(
        makeReq({ method: 'GET', url: `/api/v2/r/${r.name}`, token: t, companyId: env.seed.companyAId }),
        { params: Promise.resolve({ resource: r.name }) }
      );
      expect(res.status, r.name).toBe(200);
      expect(Array.isArray((await res.json()).rows)).toBe(true);
    }
  });

  it('ⓗ 민감 이름·개인정보 jsonb 열은 hiddenColumns 에 있다', () => {
    for (const r of productionplanningResources) {
      for (const c of cols[r.table]) {
        const hit = HIDDEN_NAME.test(c.column_name) || (c.data_type === 'jsonb' && HIDDEN_JSONB.test(c.column_name));
        if (hit) expect(r.hiddenColumns ?? [], `${r.table}.${c.column_name}`).toContain(c.column_name);
      }
    }
  });
});
