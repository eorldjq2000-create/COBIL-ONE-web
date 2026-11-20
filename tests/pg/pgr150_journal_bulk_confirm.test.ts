import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/journal-entries/route';
import { POST as bulk } from '../../src/app/api/v2/journal-entries/bulk-confirm/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';
import { journalBody, savedJournal } from './fixtures/w4_f_seed';

describe('PGR150 journal bulk confirm', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });
  const draft = async () => {
    const res = await POST(request(env, 'POST', 'journal-entries', journalBody(env)));
    expect(res.status).toBe(201);
    return res.json();
  };
  const send = (items: unknown, key?: string) =>
    bulk(request(env, 'POST', 'journal-entries/bulk-confirm', { items }, key));

  it('3건 중 1건 버전이 낡으면 2건만 확정하고 낡은 1건은 STALE_VERSION 으로 남긴다', async () => {
    const [a, b, c] = [await draft(), await draft(), await draft()];
    const res = await send([
      { id: a.id, row_version: a.row_version },
      { id: b.id, row_version: b.row_version },
      { id: c.id, row_version: '999' },
    ]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ posted: [a.id, b.id], failed: [{ id: c.id, code: 'STALE_VERSION' }] });
    expect((await savedJournal(env, a.id)).status).toBe('POSTED');
    expect((await savedJournal(env, b.id)).status).toBe('POSTED');
    expect((await savedJournal(env, c.id)).status).toBe('DRAFT');
  });

  it('이미 확정된 전표는 JOURNAL_ALREADY_POSTED 로 돌려주고 나머지는 확정한다', async () => {
    const [a, b] = [await draft(), await draft()];
    expect((await send([{ id: a.id, row_version: a.row_version }])).status).toBe(200);
    const res = await send([
      { id: a.id, row_version: a.row_version },
      { id: b.id, row_version: b.row_version },
    ]);
    expect(await res.json()).toEqual({ posted: [b.id], failed: [{ id: a.id, code: 'JOURNAL_ALREADY_POSTED' }] });
    expect((await savedJournal(env, b.id)).status).toBe('POSTED');
  });

  it('마감된 달이면 모든 건이 PERIOD_CLOSED 이고 전표는 DRAFT 그대로다', async () => {
    const [a, b] = [await draft(), await draft()];
    const sql = 'UPDATE app.accounting_period SET status=$1 WHERE company_id=$2';
    await env.admin.query(sql, ['CLOSED', env.seed.companyAId]);
    try {
      const res = await send([
        { id: a.id, row_version: a.row_version },
        { id: b.id, row_version: b.row_version },
      ]);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ posted: [], failed: [
        { id: a.id, code: 'PERIOD_CLOSED' }, { id: b.id, code: 'PERIOD_CLOSED' }] });
      expect((await savedJournal(env, a.id)).status).toBe('DRAFT');
      expect((await savedJournal(env, b.id)).status).toBe('DRAFT');
    } finally {
      await env.admin.query(sql, ['OPEN', env.seed.companyAId]);
    }
  });

  it('빈 items·101건·중복 id·모르는 키는 400 이다', async () => {
    const id = crypto.randomUUID();
    expect((await send([])).status).toBe(400);
    expect((await send(Array.from({ length: 101 }, () => ({ id: crypto.randomUUID(), row_version: '1' })))).status).toBe(400);
    expect((await send([{ id, row_version: '1' }, { id, row_version: '1' }])).status).toBe(400);
    expect((await send([{ id, row_version: '1', status: 'POSTED' }])).status).toBe(400);
  });

  it('같은 Idempotency-Key 재요청은 저장된 응답을 그대로 돌려주고 두 번 확정하지 않는다', async () => {
    const a = await draft();
    const key = crypto.randomUUID();
    const items = [{ id: a.id, row_version: a.row_version }];
    const first = await send(items, key);
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody).toEqual({ posted: [a.id], failed: [] });
    const again = await send(items, key);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(firstBody);
  });
});
