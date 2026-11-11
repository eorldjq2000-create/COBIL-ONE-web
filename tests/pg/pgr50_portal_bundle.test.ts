import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getSummary } from '../../src/app/api/v2/portal/summary/route';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { insertPostedLines } from './fixtures/portal_posted_lines';

describe('PGR50: 포털 잔액 AR 한정 및 원장 잘림 표시 (bundle)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenSum: string;
  let token501: string;
  let token3: string;
  let party501Id: string;
  let party3Id: string;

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

    await client.query(
      `INSERT INTO app.journal_entry (
        id, company_id, document_no, posting_date, description, status, idempotency_key
      ) VALUES ($1, $2, $3, $4, 'bundle test', $5, $6)`,
      [jeId, env.seed.companyAId, opts.docNo, opts.date, opts.jeStatus, `idem-je-${crypto.randomUUID()}`]
    );

    const debitAmt = opts.amt > 0 ? opts.amt : 0;
    const creditAmt = opts.amt < 0 ? Math.abs(opts.amt) : 0;

    await client.query(
      `INSERT INTO app.journal_line (
        id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount
      ) VALUES ($1, $2, $3, 1, $4, $5, $6, $7)`,
      [jlId, env.seed.companyAId, jeId, env.seed.arAccountId, opts.partyId, debitAmt, creditAmt]
    );

    await client.query(
      `INSERT INTO app.open_item (
        id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [oiId, env.seed.companyAId, opts.partyId, jlId, env.seed.arAccountId, opts.ledgerSide, opts.amt, opts.oiStatus]
    );
  }

  beforeAll(async () => {
    env = await initTestDb('pgr50_bundle');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    // 1. Summary setup (partyId = env.seed.partyId)
    const authUserSum = crypto.randomUUID();
    tokenSum = await createTestToken(authUserSum);
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.partyId, authUserSum]
    );

    const otherPartyId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-OTHER', '다른거래처', '다른거래처')`,
      [otherPartyId, env.seed.companyAId]
    );

    await client.query("SET session_replication_role = 'replica'");
    const [oiOpen, oiPartial, oiSettled, oiOther, oiAp] = Array.from({ length: 5 }, () => crypto.randomUUID());
    const [jlOpen, jlPartial, jlSettled, jlOther, jlAp] = await insertPostedLines(client, env.seed.companyAId, env.seed.arAccountId, [env.seed.partyId, env.seed.partyId, env.seed.partyId, otherPartyId, env.seed.partyId]);
    await client.query(
      `INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES
       ($1, $2, $3, $4, $10, 'AR', 100000, 'OPEN'),
       ($5, $2, $3, $11, $10, 'AR', 50000, 'PARTIALLY_SETTLED'),
       ($6, $2, $3, $12, $10, 'AR', 70000, 'SETTLED'),
       ($7, $2, $8, $13, $10, 'AR', 999, 'OPEN'),
       ($9, $2, $3, $14, $10, 'AP', 40000, 'OPEN')`,
      [
        oiOpen, env.seed.companyAId, env.seed.partyId, jlOpen,
        oiPartial, oiSettled, oiOther, otherPartyId, oiAp,
        env.seed.arAccountId, jlPartial, jlSettled, jlOther, jlAp
      ]
    );
    await client.query(
      `INSERT INTO app.open_item_allocation (id, company_id, debit_open_item_id, credit_open_item_id, amount_krw, allocated_on, idempotency_key)
       VALUES ($1, $2, $3, $4, 20000, CURRENT_DATE, $5)`,
      [crypto.randomUUID(), env.seed.companyAId, oiPartial, oiSettled, `alloc-${crypto.randomUUID()}`]
    );
    await client.query("SET session_replication_role = 'origin'");

    // 2. Ledger 501 setup
    const authUser501 = crypto.randomUUID();
    token501 = await createTestToken(authUser501);
    party501Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-501', '거래처501', '거래처501')`,
      [party501Id, env.seed.companyAId]
    );
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, party501Id, authUser501]
    );

    // 3. Ledger 3 setup
    const authUser3 = crypto.randomUUID();
    token3 = await createTestToken(authUser3);
    party3Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-3', '거래처3', '거래처3')`,
      [party3Id, env.seed.companyAId]
    );
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, party3Id, authUser3]
    );

    // Insert 501 items for party501Id and 3 items for party3Id
    await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');

    for (let i = 1; i <= 501; i++) {
      await insertLedgerItem({
        docNo: `SO-501-${i}`,
        date: '2026-08-15',
        jeStatus: 'POSTED',
        oiStatus: 'OPEN',
        ledgerSide: 'AR',
        amt: 1000,
        partyId: party501Id,
      });
    }

    for (let i = 1; i <= 3; i++) {
      await insertLedgerItem({
        docNo: `SO-3-${i}`,
        date: '2026-08-15',
        jeStatus: 'POSTED',
        oiStatus: 'OPEN',
        ledgerSide: 'AR',
        amt: 1000,
        partyId: party3Id,
      });
    }

    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');
  }, 30000);

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('포털 미수 잔액은 AP 미결을 더하지 않는다', async () => {
    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenSum }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.receivable_balance).toBe(130000);
  });

  it('원장 명세는 500건까지만 주고 truncated true 를 준다', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31', token: token501 })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entries).toHaveLength(500);
    expect(body.truncated).toBe(true);
    expect(body.balance).toBe(501000);
  });

  it('500건 이하면 truncated false', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31', token: token3 })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entries).toHaveLength(3);
    expect(body.truncated).toBe(false);
  });
});
