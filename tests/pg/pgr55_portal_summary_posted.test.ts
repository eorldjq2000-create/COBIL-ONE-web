import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getSummary } from '../../src/app/api/v2/portal/summary/route';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { toKstDateString } from '../../src/lib/kst';

describe('PGR55: 포털 미수 잔액 POSTED 조건 및 원장 명세 일치', () => {
  let env: TestEnv;
  let client: Client;
  let tokenP55: string;
  let partyP55Id: string;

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
      ) VALUES ($1, $2, $3, $4, 'pgr55 test', $5, $6)`,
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
    env = await initTestDb('pgr55_posted');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserId = crypto.randomUUID();
    tokenP55 = await createTestToken(authUserId);
    partyP55Id = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name)
       VALUES ($1, $2, 'PT-P55', '거래처P55', '거래처P55')`,
      [partyP55Id, env.seed.companyAId]
    );

    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, partyP55Id, authUserId]
    );

    await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');

    const today = toKstDateString();
    await insertLedgerItem({
      docNo: 'SO-P55-POSTED',
      date: today,
      jeStatus: 'POSTED',
      oiStatus: 'OPEN',
      ledgerSide: 'AR',
      amt: 100000,
      partyId: partyP55Id,
    });

    await insertLedgerItem({
      docNo: 'SO-P55-DRAFT',
      date: today,
      jeStatus: 'DRAFT',
      oiStatus: 'OPEN',
      ledgerSide: 'AR',
      amt: 50000,
      partyId: partyP55Id,
    });

    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');
  }, 30000);

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('P1 DRAFT 제외: receivable_balance 는 POSTED 만 합산하여 100000', async () => {
    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenP55 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.receivable_balance).toBe(100000);
  });

  it('P2 명세와 일치: 원장 명세 마지막 잔액과 요약 잔액이 일치', async () => {
    const today = toKstDateString();
    const res = await getLedger(makeReq({ method: 'GET', url: `/api/v2/portal/ledger?to=${today}`, token: tokenP55 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    const lastBalance = body.entries?.length > 0 ? body.entries[body.entries.length - 1].balance : body.opening_balance;
    const summaryRes = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenP55 }));
    const summaryBody = await summaryRes.json();
    expect(lastBalance).toBe(summaryBody.receivable_balance);
  });

  it('P3 VOID 제외 유지: AR POSTED 30000 VOID 추가 시 여전히 100000', async () => {
    await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');

    await insertLedgerItem({
      docNo: 'SO-P55-VOID',
      date: toKstDateString(),
      jeStatus: 'POSTED',
      oiStatus: 'VOID',
      ledgerSide: 'AR',
      amt: 30000,
      partyId: partyP55Id,
    });

    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');

    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenP55 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.receivable_balance).toBe(100000);
  });

  it('P4 AP 제외 유지: AP POSTED 70000 추가 시 여전히 100000', async () => {
    await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');

    await insertLedgerItem({
      docNo: 'PO-P55-AP',
      date: toKstDateString(),
      jeStatus: 'POSTED',
      oiStatus: 'OPEN',
      ledgerSide: 'AP',
      amt: 70000,
      partyId: partyP55Id,
    });

    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');

    const res = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenP55 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.receivable_balance).toBe(100000);
  });
});
