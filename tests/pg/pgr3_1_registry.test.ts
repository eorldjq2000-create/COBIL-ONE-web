import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { initMaster2Env, cleanupMaster2Env, M2Env } from './fixtures/pgr3_1_seed';
import { m2Client } from './fixtures/pgr3_1_client';
import { master2Resources } from '../../src/server/resources/domains/master2';
import { masterResources } from '../../src/server/resources/domains/master';
import { getResource } from '../../src/server/resources';

// 도메인 지도 2·3·4·10·20절에 있으나 이 레인이 등록하지 않는 테이블 (REPORT 제외 목록과 동일)
const EXCLUDED: Record<string, string> = {
  party: 'PGR3-0(master.ts)에서 이미 등록',
  item: 'PGR3-0(master.ts)에서 이미 등록',
};
const READONLY = ['party_bank_account', 'crm_stage_history', 'eco_impact', 'drawing_revision'];
// 도메인 지도 "- 상태:" 줄에서 해당 테이블의 구절을 찾는 머리말(없으면 줄 전체)
const STATE_LABEL: Record<string, string> = {
  party_bank_account: '계좌',
  price_list: '가격표',
  crm_lead: '리드',
  crm_opportunity: '기회',
  engineering_change_order: '',
  project: '프로젝트',
  timesheet: '공수',
};
const EDGE_EXCEPTIONS: string[] = []; // 지도와 다른 간선을 허용할 때만 "표>표" 로 추가

const SERVER = new Set([
  'id', 'company_id', 'branch_id', 'tax_unit_id', 'created_at', 'created_by', 'updated_at',
  'updated_by', 'cancelled_at', 'cancelled_by', 'cancel_reason', 'row_version', 'status', 'document_no',
]);
const HIDDEN_RE = /cipher|hmac|hash|secret|token|password|ssn|resident|rrn|account_no|account_number|card_no|bank_account|encrypted|private/i;
const HIDDEN_JSON_RE = /raw|payload|pii|personal|snapshot/i;
const CHILD_RE = /_(line|item|detail|allocation|ledger|history|log|snapshot|result|entry_line)$/;

const mapLines = fs
  .readFileSync(path.resolve(__dirname, '../../docs/design/pg-rebuild/01_domain_map.md'), 'utf8')
  .split(/\r?\n/);

function sectionLine(n: number, prefix: string): string {
  const start = mapLines.findIndex((l) => l.startsWith(`## ${n}. `));
  for (let i = start + 1; i < mapLines.length && !mapLines[i].startsWith('## '); i++) {
    if (mapLines[i].startsWith(prefix)) return mapLines[i];
  }
  throw new Error(`${n}절에 ${prefix} 줄이 없습니다`);
}

function parseEdges(line: string, label: string): Set<string> {
  const body = line.replace(/^- 상태:\s*/, '').replace(/\.$/, '');
  const segs = body.split(';').map((s) => s.trim());
  let seg = label ? segs.find((s) => s.startsWith(`${label} `)) : segs[0];
  if (!seg) throw new Error(`상태 구절 없음: ${label}`);
  if (label) seg = seg.slice(label.length + 1);
  const steps = seg
    .replace(/`/g, '')
    .replace(/\s*(또는|\/)\s*/g, '/')
    .split('→')
    .map((s) => s.trim().split('/'));
  const edges = new Set<string>();
  for (let i = 0; i + 1 < steps.length; i++) {
    for (const a of steps[i]) for (const b of steps[i + 1]) edges.add(`${a}>${b}`);
  }
  return edges;
}

describe('PGR3-1: master2 등록 전수 검사', () => {
  let env: M2Env;
  const cols: Record<string, { name: string; nullable: boolean; def: string | null; type: string }[]> = {};
  const checks: Record<string, string[]> = {};

  beforeAll(async () => {
    env = await initMaster2Env();
    const tables = master2Resources.map((d) => d.table);
    const res = await env.db.query(
      `SELECT table_name, column_name, is_nullable, column_default, data_type
         FROM information_schema.columns WHERE table_schema = 'app' AND table_name = ANY($1)`,
      [tables]
    );
    for (const r of res.rows) {
      (cols[r.table_name] ||= []).push({
        name: r.column_name, nullable: r.is_nullable === 'YES', def: r.column_default, type: r.data_type,
      });
    }
    for (const t of tables) {
      const c = await env.db.query(
        `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c'`,
        [`app.${t}`]
      );
      checks[t] = c.rows.map((r) => r.def as string);
    }
  });

  afterAll(async () => {
    await cleanupMaster2Env(env);
  });

  it('ⓐ 도메인 지도 테이블 집합 = 등록 ∪ 제외, 이름 중복 0, resourceType = table', () => {
    const mapped = new Set<string>();
    for (const n of [2, 3, 4, 10, 20]) {
      for (const m of sectionLine(n, '- 테이블:').matchAll(/`([a-z_]+)`/g)) mapped.add(m[1]);
    }
    const registered = master2Resources.map((d) => d.table);
    expect(new Set(registered).size).toBe(registered.length);
    expect([...mapped].sort()).toEqual([...registered, ...Object.keys(EXCLUDED)].sort());
    const names = master2Resources.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    for (const d of master2Resources) expect(d.resourceType).toBe(d.table);
    for (const t of Object.keys(EXCLUDED)) {
      expect(masterResources.some((d) => d.table === t)).toBe(true);
    }
    expect(master2Resources.filter((d) => d.readOnly).map((d) => d.table).sort()).toEqual([...READONLY].sort());
    for (const d of master2Resources) {
      if (CHILD_RE.test(d.table)) expect(d.readOnly, d.table).toBe(true);
      if (d.readOnly) expect(d.cancellable, d.table).toBeFalsy();
    }
    for (const d of master2Resources) expect(getResource(d.name), d.name).toBe(d);
  });

  it('ⓑⓒⓓⓔⓗ 테이블·열 실존, 서버 공급 열 배제, 필수 열 포함, 민감 열 숨김', () => {
    const problems: string[] = [];
    for (const d of master2Resources) {
      const tc = cols[d.table];
      if (!tc) { problems.push(`${d.table}: 테이블 없음`); continue; }
      const names = new Set(tc.map((c) => c.name));
      const need = (kind: string, list: readonly (string | undefined)[]) => {
        for (const k of list) if (k && !names.has(k)) problems.push(`${d.table}: ${kind} 열 없음 ${k}`);
      };
      const create = Object.keys(d.createSchema.shape);
      need('createSchema', create);
      need('updateSchema', Object.keys(d.updateSchema?.shape ?? {}));
      need('listColumns', d.listColumns);
      need('filters', d.filters ?? []);
      need('hiddenColumns', d.hiddenColumns ?? []);
      need('statusColumn', [d.statusColumn]);
      need('docDateColumn', [d.docDateColumn]);
      for (const k of create) if (SERVER.has(k)) problems.push(`${d.table}: createSchema 에 서버 공급 열 ${k}`);
      for (const k of Object.keys(d.updateSchema?.shape ?? {})) {
        if (SERVER.has(k)) problems.push(`${d.table}: updateSchema 에 서버 공급 열 ${k}`);
      }
      if (!d.readOnly) {
        for (const c of tc.filter((x) => !x.nullable && x.def === null && !SERVER.has(x.name))) {
          const f = d.createSchema.shape[c.name];
          if (!f) problems.push(`${d.table}: 필수 열 ${c.name} 가 createSchema 에 없음`);
          else if (f.safeParse(undefined).success) problems.push(`${d.table}: 필수 열 ${c.name} 가 optional`);
        }
      }
      if (Boolean(d.documentType) !== names.has('document_no')) problems.push(`${d.table}: documentType ↔ document_no 불일치`);
      const hidden = new Set(d.hiddenColumns ?? []);
      for (const c of tc) {
        if ((HIDDEN_RE.test(c.name) || (c.type === 'jsonb' && HIDDEN_JSON_RE.test(c.name))) && !hidden.has(c.name)) {
          problems.push(`${d.table}: 민감 열 ${c.name} 가 hiddenColumns 에 없음`);
        }
      }
      for (const k of d.listColumns) if (hidden.has(k)) problems.push(`${d.table}: 숨김 열 ${k} 가 listColumns 에 있음`);
      if (d.listColumns.length > 10) problems.push(`${d.table}: listColumns ${d.listColumns.length}개(>10)`);
    }
    expect(problems).toEqual([]);
  });

  it('ⓕ transitions 간선 = 도메인 지도 상태 줄, 모든 상태가 check 제약에 있음, 초기 상태 = 테이블 기본값', () => {
    const problems: string[] = [];
    const line = (t: string) =>
      sectionLine({ party_bank_account: 2, price_list: 3, crm_lead: 4, crm_opportunity: 4, engineering_change_order: 10, project: 20, timesheet: 20 }[t]!, '- 상태:');
    const withTransitions = master2Resources.filter((d) => d.transitions).map((d) => d.table);
    expect(withTransitions.sort()).toEqual(Object.keys(STATE_LABEL).sort());
    for (const d of master2Resources.filter((x) => x.transitions)) {
      const want = parseEdges(line(d.table), STATE_LABEL[d.table]);
      const got = new Set(Object.entries(d.transitions!).flatMap(([a, bs]) => bs.map((b) => `${a}>${b}`)));
      for (const e of want) if (!got.has(e) && !EDGE_EXCEPTIONS.includes(`${d.table}:${e}`)) problems.push(`${d.table}: 지도에 있는 간선 누락 ${e}`);
      for (const e of got) if (!want.has(e) && !EDGE_EXCEPTIONS.includes(`${d.table}:${e}`)) problems.push(`${d.table}: 지도에 없는 간선 ${e}`);
      const states = new Set([...got].flatMap((e) => e.split('>')));
      if (d.initialStatus) states.add(d.initialStatus);
      const chk = checks[d.table].find((c) => /status/.test(c) && /'[A-Z_]+'/.test(c));
      if (chk) {
        const allowed = new Set([...chk.matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]));
        for (const s of states) if (!allowed.has(s)) problems.push(`${d.table}: check 제약에 없는 상태 ${s}`);
      }
      const dflt = cols[d.table].find((c) => c.name === 'status')?.def?.match(/'([A-Z_]+)'/)?.[1];
      if (d.initialStatus !== dflt) problems.push(`${d.table}: 초기 상태 ${d.initialStatus} ≠ 테이블 기본값 ${dflt}`);
      if (JSON.stringify(d.editableStatuses) !== JSON.stringify([d.initialStatus]) ) problems.push(`${d.table}: editableStatuses 가 첫 상태만이 아님`);
    }
    expect(problems).toEqual([]);
  });

  it('ⓖ 모든 자원 GET 목록 200', async () => {
    const api = m2Client(env);
    const bad: string[] = [];
    for (const d of master2Resources) {
      const r = await api.list(d.name);
      if (r.status !== 200) bad.push(`${d.name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    expect(bad).toEqual([]);
  });
});
