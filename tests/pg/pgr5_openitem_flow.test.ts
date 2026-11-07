import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createEnv, destroyEnv, journal, run, read, pair, type OpenitemEnv } from './fixtures/pgr5_openitem_env';

describe('PGR5 openitem posted journals and exact settlement', () => {
  let env: OpenitemEnv;
  beforeAll(async () => { env = await createEnv(); });
  afterAll(async () => { await destroyEnv(env); });

  it('creates and partially settles journals atomically with legacy parity 60000', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    const body = { journal_entry_ids: [debit.entry, credit.entry], allocations: [pair(debit.line, credit.line)] };
    const res = await run(env, body, 'flow-idem');
    expect(res.status).toBe(201);
    const result = await res.json();
    expect(result.written).toEqual({ open_items: 2, allocations: 1, status_updates: 2 });
    const rows = await env.admin.query(`SELECT original_amount_krw::text, status FROM app.open_item
      WHERE journal_line_id=ANY($1::uuid[]) ORDER BY original_amount_krw`, [[debit.line, credit.line]]);
    expect(rows.rows).toEqual([
      { original_amount_krw: '-100000', status: 'PARTIALLY_SETTLED' },
      { original_amount_krw: '100000', status: 'PARTIALLY_SETTLED' },
    ]);
    const allocation = await env.admin.query('SELECT amount_krw::text FROM app.open_item_allocation WHERE id=$1', [result.allocations[0].id]);
    expect(allocation.rows).toEqual([{ amount_krw: '40000' }]);
    expect(result.items.map((item: { remaining_krw: string }) => item.remaining_krw)).toEqual(['60000', '60000']);
    const cached = await run(env, body, 'flow-idem');
    expect(cached.status).toBe(201);
    expect(await cached.json()).toEqual(result);
    expect((await env.admin.query('SELECT count(*) FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])', [[debit.line, credit.line]])).rows[0].count).toBe('2');
    const duplicate = await run(env, { journal_entry_ids: [debit.entry] });
    expect(duplicate.status).toBe(409);
    const over = await run(env, { allocations: [pair(debit.line, credit.line, '60001')] });
    expect(over.status).toBe(409);
    const full = await run(env, { allocations: [pair(debit.line, credit.line, '60000')] });
    expect(full.status).toBe(201);
    const after = await env.admin.query('SELECT status FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])', [[debit.line, credit.line]]);
    expect(after.rows.every(row => row.status === 'SETTLED')).toBe(true);
    expect((await run(env, { allocations: [pair(debit.line, credit.line, '1')] })).status).toBe(409);
  });

  it('returns signed balances matching all three legacy values', async () => {
    for (const [paid, expected] of [['40000', '60000'], ['100000', '0'], ['120000', '-20000']]) {
      const debit = await journal(env);
      const credit = await journal(env, { credit: true, amount: paid });
      expect((await run(env, { journal_entry_ids: [debit.entry, credit.entry] })).status).toBe(201);
      const res = await read(env, 'balances', { journal_entry_id: debit.entry });
      expect(res.status).toBe(200);
      const debitRows = (await res.json()).rows;
      expect(debitRows[0].balance_krw).toBe('100000');
      const creditRes = await read(env, 'balances', { journal_entry_id: credit.entry });
      const creditRows = (await creditRes.json()).rows;
      expect((BigInt(debitRows[0].balance_krw) + BigInt(creditRows[0].balance_krw)).toString()).toBe(expected);
    }
  });

  it('keeps AP separate and reports payable in its normal credit direction', async () => {
    const purchase = await journal(env, { credit: true, ap: true });
    const payment = await journal(env, { amount: '40000', ap: true });
    expect((await run(env, { journal_entry_ids: [purchase.entry, payment.entry],
      allocations: [pair(payment.line, purchase.line)] })).status).toBe(201);
    const rows = (await (await read(env, 'balances', { ledger_side: 'AP' })).json()).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ledger_side: 'AP', balance_krw: '60000', transaction_currency: 'KRW' });
  });

  it('rolls back new results and the idempotency reservation on a later invalid pair', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    const res = await run(env, { journal_entry_ids: [debit.entry, credit.entry],
      allocations: [pair(debit.line, credit.line, '40000'), pair(debit.line, credit.line, '60001')] }, 'atomic-failure');
    expect(res.status).toBe(409);
    expect((await env.admin.query('SELECT count(*) FROM app.open_item WHERE journal_line_id=ANY($1::uuid[])', [[debit.line, credit.line]])).rows[0].count).toBe('0');
    expect((await env.admin.query("SELECT count(*) FROM app.outbox_event WHERE dedupe_key='atomic-failure'")).rows[0].count).toBe('0');
  });

  it('serializes parallel generation and competing allocations', async () => {
    const debit = await journal(env);
    const credit = await journal(env, { credit: true });
    const body = { journal_entry_ids: [debit.entry, credit.entry] };
    const statuses = (await Promise.all([run(env, body), run(env, body)])).map(res => res.status).sort();
    expect(statuses).toEqual([201, 409]);
    const settle = { allocations: [pair(debit.line, credit.line, '60000')] };
    expect((await Promise.all([run(env, settle), run(env, settle)])).map(res => res.status).sort()).toEqual([201, 409]);
    expect((await env.admin.query(`SELECT sum(amount_krw)::text AS total FROM app.open_item_allocation
      WHERE debit_open_item_id=(SELECT id FROM app.open_item WHERE journal_line_id=$1)`, [debit.line])).rows[0].total).toBe('60000');
  });
});
