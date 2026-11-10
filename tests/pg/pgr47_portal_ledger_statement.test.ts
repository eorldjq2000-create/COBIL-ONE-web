import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { toKstDateString } from '../../src/lib/kst';

describe('PGR47: 포털 원장 기간 명세 (Portal Ledger Statement)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let partyAId: string;
  let partyBId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr47_portal_ledger');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserIdA = crypto.randomUUID();
    tokenA = await createTestToken(authUserIdA);

    partyAId = env.seed.partyId;
    partyBId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES
       ($1, $2, 'PT-B', '거래처B', '거래처B')`,
      [partyBId, env.seed.companyAId]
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
        ) VALUES ($1, $2, $3, $4, 'statement test', $5, $6)`,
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

    // E1 2026-07-15 'SO-1' +100000 (기간 전)
    await insertLedgerItem({ docNo: 'SO-1', date: '2026-07-15', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 100000, partyId: partyAId });
    // E2 2026-08-10 'SO-2' +300000
    await insertLedgerItem({ docNo: 'SO-2', date: '2026-08-10', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 300000, partyId: partyAId });
    // E3 2026-08-20 'RC-1' -150000
    await insertLedgerItem({ docNo: 'RC-1', date: '2026-08-20', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: -150000, partyId: partyAId });
    // E4 2026-08-25 'SO-3' +50000, 전표 status 'DRAFT'(빠져야 함)
    await insertLedgerItem({ docNo: 'SO-3', date: '2026-08-25', jeStatus: 'DRAFT', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 50000, partyId: partyAId });
    // E5 2026-08-26 'SO-4' +70000, open_item status 'VOID'(빠져야 함)
    await insertLedgerItem({ docNo: 'SO-4', date: '2026-08-26', jeStatus: 'POSTED', oiStatus: 'VOID', ledgerSide: 'AR', amt: 70000, partyId: partyAId });
    // E6 2026-08-27 'AP-1' +999 ledger_side 'AP'(빠져야 함)
    await insertLedgerItem({ docNo: 'AP-1', date: '2026-08-27', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AP', amt: 999, partyId: partyAId });
    // 거래처 B 의 E7 2026-08-12 +888888(빠져야 함)
    await insertLedgerItem({ docNo: 'SO-B', date: '2026-08-12', jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 888888, partyId: partyBId });
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('기간 명세', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31', token: tokenA })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.opening_balance).toBe(100000);
    expect(body.balance).toBe(250000);
    expect(body.as_of).toBe('2026-08-31');
    expect(body.entries).toHaveLength(2);
    expect(body.entries).toEqual([
      { date: '2026-08-10', type: 'SALE', amount: 300000, balance: 400000, ref_no: 'SO-2' },
      { date: '2026-08-20', type: 'COLLECTION', amount: 150000, balance: 250000, ref_no: 'RC-1' },
    ]);
  });

  it('기존 목록 키 유지', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-08-01&to=2026-08-31', token: tokenA })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.rows)).toBe(true);
    expect(typeof body.total).toBe('number');
  });

  it('기본 기간', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger', token: tokenA })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.as_of).toBe(toKstDateString());
  });

  it('역순 기간은 400', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-09-01&to=2026-08-01', token: tokenA })
    );
    expect(res.status).toBe(400);
  });

  it('형식 오류는 400', async () => {
    const res1 = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=2026-13-01&to=2026-08-01', token: tokenA })
    );
    expect(res1.status).toBe(400);

    const res2 = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?from=abc', token: tokenA })
    );
    expect(res2.status).toBe(400);
  });

  it('알 수 없는 키는 400', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger?foo=1', token: tokenA })
    );
    expect(res.status).toBe(400);
  });
});
