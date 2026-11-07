import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayKst } from '../../src/server/time/kstDate';
import { createEnv, destroyEnv, journal, run, read, pair, type OpenitemEnv } from './fixtures/pgr5_openitem_env';

describe('PGR5 openitem currency snapshots and dated reporting', () => {
  let env: OpenitemEnv;
  beforeAll(async () => { env = await createEnv(); });
  afterAll(async () => { await destroyEnv(env); });

  it('preserves all aging boundaries, due dates and KST date-only responses', async () => {
    const expected = { '0_30': '200', '31_60': '200', '61_90': '200', OVER_90: '100' };
    for (const due of ['2026-11-07', '2026-10-08', '2026-10-07', '2026-09-08',
      '2026-09-07', '2026-08-09', '2026-08-08']) {
      const source = await journal(env, { amount: '100', date: '2026-01-01', due });
      expect((await run(env, { journal_entry_ids: [source.entry] })).status).toBe(201);
    }
    const result = await (await read(env, 'aging')).json();
    expect(result.as_of).toBe('2026-11-07');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].buckets_krw).toEqual(expected);
    expect(result.rows[0].balance_krw).toBe('700');
    expect(todayKst(new Date('2026-11-06T15:00:00Z'))).toBe('2026-11-07');
  });

  it('reconstructs balances before and after settlement, even for SETTLED items', async () => {
    const debit = await journal(env, { amount: '12345', date: '2026-11-01' });
    const credit = await journal(env, { amount: '12345', credit: true, date: '2026-11-02' });
    expect((await run(env, { journal_entry_ids: [debit.entry, credit.entry], allocated_on: '2026-11-03',
      allocations: [pair(debit.line, credit.line, '12345')] })).status).toBe(201);
    for (const [date, expected] of [['2026-11-01', '12345'], ['2026-11-02', '12345'], ['2026-11-03', '0']]) {
      const result = await (await read(env, 'balances', { as_of: date, journal_entry_id: debit.entry })).json();
      expect(result.rows[0].balance_krw).toBe(expected);
    }
    expect((await (await read(env, 'balances', { as_of: '2026-10-31', journal_entry_id: debit.entry })).json()).rows).toEqual([]);
  });

  it('rejects settlement before either source posting date', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    expect((await run(env, { journal_entry_ids: [debit.entry, credit.entry], allocated_on: '2026-11-06',
      allocations: [pair(debit.line, credit.line)] })).status).toBe(409);
    expect((await env.admin.query('SELECT count(*) FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])',
      [[debit.line, credit.line]])).rows[0].count).toBe('0');
  });

  it('keeps KRW and USD balances separate and settles both units exactly', async () => {
    const debit = await journal(env, { foreign: '100.0000', rate: '1000.0000000000' });
    const credit = await journal(env, { credit: true, amount: '40000', foreign: '40', rate: '1000' });
    const result = await run(env, { journal_entry_ids: [debit.entry, credit.entry],
      allocations: [pair(debit.line, credit.line, '40000', '40.0000')] });
    expect(result.status).toBe(201);
    const snapshot = await env.admin.query(`SELECT transaction_currency, original_amount_foreign::text,
      exchange_rate::text, exchange_rate_source, exchange_rate_date::text, fx_rounding
      FROM app.open_item WHERE journal_line_id=$1`, [debit.line]);
    expect(snapshot.rows[0]).toEqual({ transaction_currency: 'USD', original_amount_foreign: '100.0000',
      exchange_rate: '1000.0000000000', exchange_rate_source: 'TEST',
      exchange_rate_date: '2026-11-07', fx_rounding: 'ROUND' });
    const rows = (await (await read(env, 'balances', { transaction_currency: 'USD' })).json()).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ balance_krw: '60000', balance_foreign: '60.0000' });
    expect((await (await read(env, 'aging', { transaction_currency: 'USD' })).json()).rows[0]
      .buckets_foreign['0_30']).toBe('60.0000');
  });

  it('rolls back mismatched currency snapshots and foreign over-allocation', async () => {
    const debit = await journal(env, { foreign: '100', rate: '1000' });
    const credit = await journal(env, { credit: true, amount: '120000', foreign: '100', rate: '1200' });
    const result = await run(env, { journal_entry_ids: [debit.entry, credit.entry],
      allocations: [pair(debit.line, credit.line, '40000', '40')] });
    expect(result.status).toBe(409);
    expect((await env.admin.query('SELECT count(*) FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])',
      [[debit.line, credit.line]])).rows[0].count).toBe('0');
  });

  it('keeps bigint maximum exact in API output and rejects malformed amounts and dates', async () => {
    const source = await journal(env, { amount: '9223372036854775807' });
    const res = await run(env, { journal_entry_ids: [source.entry] });
    expect(res.status).toBe(201);
    expect((await res.json()).items[0].remaining_krw).toBe('9223372036854775807');
    for (const amount of ['abc', '1.1', '1e3', '0', '-1', '9223372036854775808']) {
      expect((await run(env, { allocations: [pair(source.line, '10000000-0000-4000-8000-000000000002', amount)] })).status).toBe(400);
    }
    for (const date of ['', '2026-02-30', '2026-11-07T00:00:00Z']) {
      expect((await read(env, 'balances', { as_of: date })).status).toBe(400);
    }
  });
});
