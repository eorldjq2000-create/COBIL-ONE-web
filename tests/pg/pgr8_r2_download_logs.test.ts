import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initR8R2Db, cleanupR8R2Db, R8R2Env } from './fixtures/pgr8_r2_fixture';
import { api } from './fixtures/pgr3_7_helper';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { hrapprovalResources } from '../../src/server/resources/domains/hr_approval';
import { getResource } from '../../src/server/resources';

describe('PGR8-R2: 감사 로그 운영 등록과 추가 전용 보장', () => {
  let env: R8R2Env;
  beforeAll(async () => { env = await initR8R2Db(); });
  afterAll(async () => { await cleanupR8R2Db(env?.testDbName); });

  it('download-logs가 인사 자원 묶음과 운영 기본 레지스트리에 등록됨', () => {
    expect(hrapprovalResources.map((r) => r.name)).toContain('download-logs');
    expect(getResource('download-logs')?.readOnly).toBe(true);
  });

  it('download-logs: 목록·단건 회사 격리, API 쓰기 405, DB 수정·삭제 거부', async () => {
    const own = { token: env.tokenA, companyId: env.seed.companyAId };
    const other = { token: env.tokenB, companyId: env.seed.companyBId };
    expect((await api.create('download-logs', { ...own, body: {} })).status).toBe(405);
    const pg = new Client({ ...adminConfig, database: env.testDbName });
    await pg.connect();
    try {
      const insertRes = await pg.query(`INSERT INTO app.download_log (company_id, applicant_id, downloaded_by)
        VALUES ($1, $2, $3) RETURNING id`, [env.seed.companyAId, env.ids.candidate, env.seed.userAId]);
      const id = insertRes.rows[0].id;
      const listRes = await api.list('download-logs', { ...own, search: { applicant_id: env.ids.candidate } });
      expect(listRes.status).toBe(200);
      expect(listRes.body.rows.some((r: any) => r.id === id)).toBe(true);
      expect(listRes.body.rows.find((r: any) => r.id === id)).toMatchObject({
        applicant_id: env.ids.candidate, downloaded_by: env.seed.userAId,
      });
      const otherRes = await api.list('download-logs', { ...other, search: { applicant_id: env.ids.candidate } });
      expect(otherRes.status).toBe(200);
      expect(otherRes.body.rows.some((r: any) => r.id === id)).toBe(false);
      expect((await api.get('download-logs', { ...own, id })).status).toBe(200);
      expect((await api.get('download-logs', { ...other, id })).status).toBe(404);
      expect((await api.patch('download-logs', { ...own, id, body: { row_version: 1, applicant_id: '변조' } })).status).toBe(405);
      expect((await api.transition('download-logs', { ...own, id, body: { from: 'DRAFT', to: 'APPROVED' } })).status).toBe(405);
      expect((await api.cancel('download-logs', { ...own, id, body: { reason: '취소 시도' } })).status).toBe(405);
      await expect(pg.query(`UPDATE app.download_log SET applicant_id = 'hacked' WHERE id = $1`, [id]))
        .rejects.toThrow(/append-only/i);
      await expect(pg.query('DELETE FROM app.download_log WHERE id = $1', [id])).rejects.toThrow(/append-only/i);
      const stored = await pg.query('SELECT applicant_id FROM app.download_log WHERE id = $1', [id]);
      expect(stored.rows[0].applicant_id).toBe(env.ids.candidate);
    } finally { await pg.end(); }
  });
});
