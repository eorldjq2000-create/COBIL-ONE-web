import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { createTestToken, adminConfig } from './fixtures/pgr3_0_fixture';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';
import { mapTables, mapEdges } from './fixtures/pgr3_8_map';
import { getAllResources } from '../../src/server/resources/registry';
import { groupwareserviceResources } from '../../src/server/resources/domains/groupware_service';
import type { ResourceDef } from '../../src/server/resources/types';

const EXCLUDED_TABLES: string[] = [];

const SERVER_COLS = [
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by',
  'updated_at', 'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason',
  'row_version', 'status', 'document_no',
];

const SENSITIVE =
  /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/i;
const PII_JSON = /raw|payload|pii|personal|snapshot/i;

const defEdges = (d: ResourceDef) =>
  Object.entries(d.transitions ?? {}).flatMap(([from, tos]) =>
    tos.map((to) => `${d.table}:${from}>${to}`)
  );

describe('PGR3-8: 그룹웨어·서비스 자원 등록 전수 검사 (24~28절)', () => {
  let env: R8Env;
  let db: Client;
  let token: string;
  const cols: Record<string, { name: string; type: string; req: boolean }[]> = {};

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    const r = await db.query(
      `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema = 'app'`
    );
    for (const x of r.rows) {
      (cols[x.table_name] ??= []).push({
        name: x.column_name,
        type: x.data_type,
        req: x.is_nullable === 'NO' && x.column_default === null,
      });
    }
  });

  afterAll(async () => {
    await db?.end();
    await cleanupR8Db(env?.testDbName);
  });

  const names = (d: ResourceDef) => (cols[d.table] ?? []).map((c) => c.name);

  it('ⓐ 지도 24~28절 테이블 = 등록 ∪ 제외, 이름 중복 0, resourceType = table', () => {
    const registered = groupwareserviceResources.map((d) => d.table);
    expect(new Set(mapTables).size).toBe(mapTables.length);
    expect([...registered, ...EXCLUDED_TABLES].sort()).toEqual([...mapTables].sort());
    const resNames = groupwareserviceResources.map((d) => d.name);
    expect(new Set(resNames).size).toBe(resNames.length);
    expect(new Set(registered).size).toBe(registered.length);
    for (const d of groupwareserviceResources) {
      expect(d.resourceType).toBe(d.table);
    }
    const all = getAllResources().map((d) => d.name);
    for (const n of resNames) expect(all).toContain(n);
  });

  it('ⓑ 테이블 실존 · ⓒ 스키마 키/목록/필터/숨김/상태/날짜 열 실존', () => {
    for (const d of groupwareserviceResources) {
      expect(cols[d.table], `${d.table} 없음`).toBeDefined();
      const have = new Set(names(d));
      const refs = [
        ...Object.keys(d.createSchema.shape),
        ...Object.keys(d.updateSchema?.shape ?? {}),
        ...d.listColumns,
        ...(d.filters ?? []),
        ...(d.hiddenColumns ?? []),
        ...(d.statusColumn ? [d.statusColumn] : []),
        ...(d.docDateColumn ? [d.docDateColumn] : []),
      ];
      for (const c of refs) expect(have.has(c), `${d.table}.${c}`).toBe(true);
      if (d.transitions || d.initialStatus) {
        expect(have.has(d.statusColumn ?? 'status')).toBe(true);
      }
    }
  });

  it('ⓓ createSchema 에 서버 공급 열 없음', () => {
    for (const d of groupwareserviceResources) {
      for (const k of Object.keys(d.createSchema.shape)) {
        expect(SERVER_COLS, `${d.table}.${k}`).not.toContain(k);
      }
    }
  });

  it('ⓔ 필수 키 = NOT NULL·기본값 없는 열(서버 공급 제외), 쓰기 가능 자원만', () => {
    for (const d of groupwareserviceResources.filter((x) => !x.readOnly)) {
      const needed = (cols[d.table] ?? [])
        .filter((c) => c.req && !SERVER_COLS.includes(c.name))
        .map((c) => c.name)
        .sort();
      const required = Object.entries(d.createSchema.shape)
        .filter(([, s]) => !(s as any).safeParse(undefined).success)
        .map(([k]) => k)
        .sort();
      expect(required, d.table).toEqual(needed);
    }
  });

  it('ⓕ transitions 간선 = 지도 상태 줄, 모든 상태가 check 제약에 있음', async () => {
    const actual = new Set(groupwareserviceResources.flatMap(defEdges));
    expect([...actual].sort()).toEqual([
      ...mapEdges(), 'meeting:SCHEDULED>IN_PROGRESS', 'meeting:IN_PROGRESS>FINALIZED',
    ].sort());
    // meeting은 0001부터 status check가 없다. 전이는 API 계약으로 검증한다(0027에서 추가 금지).
    for (const d of groupwareserviceResources.filter((x) => x.transitions && x.table !== 'meeting')) {
      const r = await db.query(
        `SELECT pg_get_constraintdef(c.oid) AS def FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
         WHERE n.nspname = 'app' AND t.relname = $1 AND c.contype = 'c'`,
        [d.table]
      );
      const defs = r.rows.map((x) => x.def as string).filter((x) => x.includes('status'));
      expect(defs.length, `${d.table} status check`).toBeGreaterThan(0);
      const states = new Set([
        ...Object.keys(d.transitions!),
        ...Object.values(d.transitions!).flat(),
      ]);
      for (const s of states) {
        expect(defs.some((x) => x.includes(`'${s}'`)), `${d.table} ${s}`).toBe(true);
      }
      if (d.initialStatus) expect(states.has(d.initialStatus)).toBe(true);
    }
  });

  it('ⓖ 모든 자원 GET 목록 200', async () => {
    for (const d of groupwareserviceResources) {
      const res = await api.list(d.name, { token, companyId: env.seed.companyAId });
      expect(res.status, d.name).toBe(200);
      expect(Array.isArray(res.body.rows)).toBe(true);
    }
  });

  it('ⓗ 민감 열·개인정보 jsonb 가 hiddenColumns 에 모두 있음', () => {
    for (const d of groupwareserviceResources) {
      const hidden = new Set(d.hiddenColumns ?? []);
      for (const c of cols[d.table] ?? []) {
        const sensitive =
          SENSITIVE.test(c.name) || (c.type === 'jsonb' && PII_JSON.test(c.name));
        if (sensitive) {
          expect(hidden.has(c.name), `${d.table}.${c.name}`).toBe(true);
        }
      }
    }
  });

  it('readOnly 목록은 의도한 8개 (규칙 ②·③, 회의·댓글 쓰기 허용)', () => {
    const ro = groupwareserviceResources
      .filter((d) => d.readOnly)
      .map((d) => d.table)
      .sort();
    expect(ro).toEqual([
      'calendar_participant',
      'doc_version',
      'helpdesk_assignment',
      'rental_deposit',
      'rental_invoice_link',
      'service_charge',
      'service_part_usage',
      'service_visit',
    ]);
    for (const d of groupwareserviceResources.filter((x) => x.readOnly)) {
      expect(d.cancellable).toBeFalsy();
    }
  });
});
