import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';

describe('PGR48: 포털 원장 기간 경계 (Portal Ledger Boundary)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let partyAId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr48_portal_ledger_boundary');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserIdA = crypto.randomUUID();
    tokenA = await createTestToken(authUserIdA);

    partyAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES
       ($1, $2, 'PT-PGR48-A', '거래처A', '거래처A')`,
      [partyAId, env.seed.companyAId]
    );

    const principalAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalAId, env.seed.companyAId, partyAId, authUserIdA]
    );

    async function insertLedgerItem(opts: {
      docNo: string;
      date: string;
      jeStatus: 'POSTED' | 'DRAFT';
      oiStatus: 'OPEN' | 'VOID';
      ledgerSide: 'AR' | 'AP';
      amt: number;
      partyId: string;
    }) {
      const jeId = crypto.randomUUID();
      const jlId = crypto.randomUUID();
      const oiId = crypto.randomUUID();

      await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
      await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
      await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');

      await client.query(
        `INSERT INTO app.journal_entry (
          id, company_id, document_no, posting_date, description, status, idempotency_key
        ) VALUES ($1, $2, $3, $4, 'boundary test', $5, $6)`,
        [jeId, env.seed.companyAId, opts.docNo, opts.date, opts.jeStatus, `idem-je-${crypto.randomUUID()}`]
      );

      const debitAmt = opts.amt > 0 ? opts.amt : 0;
      const creditAmt = opts.amt < 0 ? Math.abs(opts.amt) : 0;

      await client.query(
        `INSERT INTO app.journal_line (
          id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount
        ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7)`,
        [
          jlId,
          env.seed.companyAId,
          jeId,
          env.seed.arAccountId,
          opts.partyId,
          debitAmt,
          creditAmt,
        ]
      );

      await client.query(
        `INSERT INTO app.open_item (
          id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          oiId,
          env.seed.companyAId,
          opts.partyId,
          jlId,
          env.seed.arAccountId,
          opts.ledgerSide,
          opts.amt,
          opts.oiStatus,
        ]
      );

      await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
      await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
      await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');
    }

    // B-0 2026-07-31 100000
    await insertLedgerItem({ docNo: 'B-0', date: '2026-07-31', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 100000, partyId: partyAId });
    // B-1 2026-08-01 20000
    await insertLedgerItem({ docNo: 'B-1', date: '2026-08-01', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 20000, partyId: partyAId });
    // B-2 2026-08-31 30000
    await insertLedgerItem({ docNo: 'B-2', date: '2026-08-31', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 30000, partyId: partyAId });
    // B-3 2026-09-01 40000
    await insertLedgerItem({ docNo: 'B-3', date: '2026-09-01', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 40000, partyId: partyAId });
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('기간 경계: from 당일·to 당일 포함, to 다음날 제외', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31', token: tokenA })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.opening_balance).toBe(100000);
    expect(body.entries).toHaveLength(2);
    expect(body.entries[0].date).toBe('2026-08-01');
    expect(body.entries[0].amount).toBe(20000);
    expect(body.entries[0].balance).toBe(120000);
    expect(body.entries[1].date).toBe('2026-08-31');
    expect(body.entries[1].amount).toBe(30000);
    expect(body.entries[1].balance).toBe(150000);
    expect(body.balance).toBe(150000);
    expect(body.as_of).toBe('2026-08-31');
  });

  it('from=to 하루 기간', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-31&to=2026-08-31', token: tokenA })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.opening_balance).toBe(120000);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].date).toBe('2026-08-31');
    expect(body.entries[0].balance).toBe(150000);
    expect(body.balance).toBe(150000);
  });
});
