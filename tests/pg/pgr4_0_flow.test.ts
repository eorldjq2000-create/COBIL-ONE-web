import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  admin, api, documentBody, initDocuments, snapshot, type DocumentEnv,
} from './fixtures/pgr4_0_fixture';

describe('PGR4-0: 문서와 행의 원자적 흐름', () => {
  let env: DocumentEnv;
  beforeAll(async () => { env = await initDocuments(); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });

  it('마이그레이션의 cobil_app 행 DELETE 권한 확인', async () => {
    const result = await admin(env, (client) => client.query(
      "SELECT has_table_privilege('cobil_app', 'app.purchase_order_line', 'DELETE') AS allowed"
    ));
    expect(result.rows[0].allowed).toBe(true);
  });

  it('생성 201 → 행 교체 200 → 옛 버전 409 → 확정 200 → 재교체·재확정 409', async () => {
    const created = await api(env, 'create', documentBody(env));
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const { header, lines } = created.json;
    expect(header.status).toBe('DRAFT');
    expect(header.document_no).toMatch(/^PO-2026-/);
    expect(lines).toHaveLength(3);
    expect(lines.map((line: any) => line.line_no)).toEqual([1, 2, 3]);
    for (const line of lines) {
      expect(line.purchase_order_id).toBe(header.id);
      expect(line.company_id).toBe(env.seed.companyAId);
      expect(line.created_by).toBe(env.seed.memberAId);
    }
    const version = Number(header.row_version);
    const replacement = documentBody(env, 2, '150', '15').lines;
    const replaced = await api(env, 'replace', { row_version: version, lines: replacement }, { id: header.id });
    expect(replaced.status, JSON.stringify(replaced.json)).toBe(200);
    expect(replaced.json.lines).toHaveLength(2);
    expect(Number(replaced.json.header.row_version)).toBe(version + 1);
    const stored = await admin(env, (client) => client.query(
      'SELECT id, line_no FROM app.purchase_order_line WHERE purchase_order_id = $1 ORDER BY line_no', [header.id]
    ));
    expect(stored.rows.map((line) => line.line_no)).toEqual([1, 2]);
    expect(stored.rows.every((line) => !lines.some((old: any) => old.id === line.id))).toBe(true);
    const stale = await api(env, 'replace', { row_version: version, lines: replacement }, { id: header.id });
    expect(stale.status).toBe(409);
    expect(stale.json.error.code).toBe('VERSION_CONFLICT');
    const confirmed = await api(env, 'confirm', { row_version: version + 1 }, { id: header.id });
    expect(confirmed.status, JSON.stringify(confirmed.json)).toBe(200);
    expect(confirmed.json.header.status).toBe('ISSUED');
    expect(Number(confirmed.json.header.row_version)).toBe(version + 2);
    const before = await snapshot(env);
    expect((await api(env, 'replace', { row_version: version + 2, lines: replacement }, { id: header.id })).status).toBe(409);
    expect((await api(env, 'confirm', { row_version: version + 2 }, { id: header.id })).status).toBe(409);
    expect(await snapshot(env)).toEqual(before);
  });

  it.each([0, 501])('행 %i개 생성·교체는 400이고 쓰기 없음', async (count) => {
    const created = await api(env, 'create', documentBody(env, 1));
    expect(created.status).toBe(201);
    const before = await snapshot(env);
    const body = documentBody(env, count);
    expect((await api(env, 'create', body)).status).toBe(400);
    expect((await api(env, 'replace', {
      row_version: Number(created.json.header.row_version), lines: body.lines,
    }, { id: created.json.header.id })).status).toBe(400);
    expect(await snapshot(env)).toEqual(before);
  });

  it('최댓값 500개 행을 생성하고 확정한다', async () => {
    const created = await api(env, 'create', documentBody(env, 500));
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    expect(created.json.lines).toHaveLength(500);
    const confirmed = await api(env, 'confirm', {
      row_version: Number(created.json.header.row_version),
    }, { id: created.json.header.id });
    expect(confirmed.status, JSON.stringify(confirmed.json)).toBe(200);
  });

  it.each(['supply_amount_krw', 'tax_amount_krw'] as const)('합계 %s 불일치는 409 TOTAL_MISMATCH', async (column) => {
    const body = documentBody(env);
    body.header[column] = '1';
    const created = await api(env, 'create', body);
    expect(created.status).toBe(201);
    const before = await snapshot(env);
    const result = await api(env, 'confirm', { row_version: 1 }, { id: created.json.header.id });
    expect(result.status).toBe(409);
    expect(result.json.error.code).toBe('TOTAL_MISMATCH');
    expect(await snapshot(env)).toEqual(before);
  });

  it('안전정수 너머 금액도 1원 차이까지 검사한다', async () => {
    const body = documentBody(env, 1, '9007199254740993', '0');
    const created = await api(env, 'create', body);
    expect(created.status).toBe(201);
    expect((await api(env, 'confirm', { row_version: 1 }, { id: created.json.header.id })).status).toBe(200);
    body.header.supply_amount_krw = '9007199254740992';
    const bad = await api(env, 'create', body);
    expect(bad.status).toBe(201);
    const result = await api(env, 'confirm', { row_version: 1 }, { id: bad.json.header.id });
    expect(result.status).toBe(409);
    expect(result.json.error.code).toBe('TOTAL_MISMATCH');
  });

  it('취소된 행은 확정의 최소 행 수에서 제외한다', async () => {
    const created = await api(env, 'create', documentBody(env, 1));
    expect(created.status).toBe(201);
    await admin(env, (client) => client.query(
      `UPDATE app.purchase_order_line SET cancelled_at = clock_timestamp(),
       cancelled_by = $1, cancel_reason = '시험 취소' WHERE purchase_order_id = $2`,
      [env.seed.memberAId, created.json.header.id]
    ));
    const before = await snapshot(env);
    const result = await api(env, 'confirm', { row_version: 1 }, { id: created.json.header.id });
    expect(result.status).toBe(409);
    expect(await snapshot(env)).toEqual(before);
  });

  it('행 INSERT 실패 시 생성과 교체의 머리글·행·감사·멱등 저장 모두 롤백', async () => {
    const body = documentBody(env);
    body.lines[1].quantity = '0';
    const before = await snapshot(env);
    const failed = await api(env, 'create', body);
    expect(failed.status).toBe(409);
    expect(JSON.stringify(failed.json)).not.toMatch(/purchase_order_line|quantity|23514/);
    expect(await snapshot(env)).toEqual(before);
    const created = await api(env, 'create', documentBody(env));
    expect(created.status).toBe(201);
    const existing = await snapshot(env);
    const replacement = await api(env, 'replace', { row_version: 1, lines: body.lines }, { id: created.json.header.id });
    expect(replacement.status).toBe(409);
    expect(await snapshot(env)).toEqual(existing);
  });

  it('취소된 DRAFT 문서의 행 교체와 확정은 409', async () => {
    const created = await api(env, 'create', documentBody(env));
    expect(created.status).toBe(201);
    const id = created.json.header.id;
    await admin(env, (client) => client.query(
      `UPDATE app.purchase_order SET cancelled_at = clock_timestamp(),
       cancelled_by = $1, cancel_reason = '시험 취소' WHERE id = $2`, [env.seed.memberAId, id]
    ));
    const before = await snapshot(env);
    expect((await api(env, 'replace', { row_version: 2, lines: documentBody(env).lines }, { id })).status).toBe(409);
    expect((await api(env, 'confirm', { row_version: 2 }, { id })).status).toBe(409);
    expect(await snapshot(env)).toEqual(before);
  });
});
