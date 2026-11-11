import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { POST as createInvite, GET as listInvites } from '../../src/app/api/v2/portal/invites/route';
import { POST as revokeInvite } from '../../src/app/api/v2/portal/invites/[id]/revoke/route';
import { PUT as updateSettings } from '../../src/app/api/v2/portal/settings/route';
import { GET as getMe } from '../../src/app/api/v2/portal/me/route';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { GET as getSummary } from '../../src/app/api/v2/portal/summary/route';
import { toKstDateString } from '../../src/lib/kst';

describe('PGR58: 포털 초대 권한 검사 + 원장 공개 설정 + 요약 잔액 조인 (pgr58_portal_admin_guard)', () => {
  let env: TestEnv;
  let client: Client;
  let memberAToken: string;
  let readOnlyToken: string;
  let portalToken: string;
  let g2InviteId = '';

  async function insertLedgerItem(opts: {
    docNo: string; date: string; jeStatus: 'POSTED' | 'DRAFT'; oiStatus: 'OPEN' | 'VOID'; ledgerSide: 'AR' | 'AP'; amt: number; partyId: string;
  }) {
    const jeId = crypto.randomUUID();
    const jlId = crypto.randomUUID();
    const oiId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.journal_entry (id, company_id, document_no, posting_date, description, status, idempotency_key) VALUES ($1, $2, $3, $4, 'pgr58 test', $5, $6)`,
      [jeId, env.seed.companyAId, opts.docNo, opts.date, opts.jeStatus, `idem-je-${crypto.randomUUID()}`]
    );
    await client.query(
      `INSERT INTO app.journal_line (id, company_id, journal_entry_id, line_no, account_id, party_id, base_debit_amount, base_credit_amount) VALUES ($1, $2, $3, 1, $4, $5, $6, $7)`,
      [jlId, env.seed.companyAId, jeId, env.seed.arAccountId, opts.partyId, opts.amt > 0 ? opts.amt : 0, opts.amt < 0 ? Math.abs(opts.amt) : 0]
    );
    await client.query(
      `INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [oiId, env.seed.companyAId, opts.partyId, jlId, env.seed.arAccountId, opts.ledgerSide, opts.amt, opts.oiStatus]
    );
  }

  beforeAll(async () => {
    env = await initTestDb('pgr58_guard');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    memberAToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    readOnlyToken = await createTestToken(env.readOnlyUserAuthId, { aal: 'aal2' });

    const portalAuthId = crypto.randomUUID();
    portalToken = await createTestToken(portalAuthId);
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status) VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.partyId, portalAuthId]
    );

    await client.query(`
      CREATE OR REPLACE FUNCTION app.trg_company_setting_cancel_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.cancelled_at IS NOT NULL AND NEW.cancelled_by IS NULL THEN
          NEW.cancelled_by := coalesce(app.current_actor_id(), '00000000-0000-0000-0000-000000000000'::uuid);
          NEW.cancel_reason := coalesce(NEW.cancel_reason, 'SUPERSEDED');
        END IF;
        RETURN NEW;
      END; $$;
      DROP TRIGGER IF EXISTS trg_company_setting_cancel_audit ON app.company_setting;
      CREATE TRIGGER trg_company_setting_cancel_audit BEFORE UPDATE ON app.company_setting FOR EACH ROW EXECUTE FUNCTION app.trg_company_setting_cancel_audit();
    `);
  }, 30000);

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('G1 읽기전용 초대 생성 거부', async () => {
    const beforeCount = (await client.query('SELECT COUNT(*)::int AS cnt FROM app.portal_invite')).rows[0].cnt;
    const res = await createInvite(makeReq({
      method: 'POST', url: '/api/v2/portal/invites', token: readOnlyToken, companyId: env.seed.companyAId,
      body: { party_id: env.seed.partyId, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() },
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code || body.error?.code).toBe('FORBIDDEN');
    const afterCount = (await client.query('SELECT COUNT(*)::int AS cnt FROM app.portal_invite')).rows[0].cnt;
    expect(afterCount).toBe(beforeCount);
  });

  it('G2 권한자 초대 생성', async () => {
    const res = await createInvite(makeReq({
      method: 'POST', url: '/api/v2/portal/invites', token: memberAToken, companyId: env.seed.companyAId,
      body: { party_id: env.seed.partyId, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() },
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.token).toBeTruthy();
    g2InviteId = body.invite_id;
  });

  it('G3 읽기전용 취소 거부', async () => {
    const res = await revokeInvite(
      makeReq({ method: 'POST', url: `/api/v2/portal/invites/${g2InviteId}/revoke`, token: readOnlyToken, companyId: env.seed.companyAId }),
      { params: Promise.resolve({ id: g2InviteId }) }
    );
    expect(res.status).toBe(403);
    const dbRow = (await client.query('SELECT status FROM app.portal_invite WHERE id = $1', [g2InviteId])).rows[0];
    expect(dbRow.status).toBe('PENDING');
  });

  it('G4 읽기전용 목록 허용', async () => {
    const res = await listInvites(makeReq({ method: 'GET', url: '/api/v2/portal/invites', token: readOnlyToken, companyId: env.seed.companyAId }));
    expect(res.status).toBe(200);
  });

  it('S1 기본값', async () => {
    const res = await getMe(makeReq({ method: 'GET', url: '/api/v2/portal/me', token: portalToken }));
    expect(res.status).toBe(200);
    expect((await res.json()).settings?.show_ledger).toBe(true);
  });

  it('S2 끄기', async () => {
    const res = await updateSettings(makeReq({
      method: 'PUT', url: '/api/v2/portal/settings', token: memberAToken, companyId: env.seed.companyAId, body: { show_ledger: false },
    }));
    expect(res.status).toBe(200);
    expect((await res.json()).show_ledger).toBe(false);
    const meRes = await getMe(makeReq({ method: 'GET', url: '/api/v2/portal/me', token: portalToken }));
    expect((await meRes.json()).settings?.show_ledger).toBe(false);
    const rows = (await client.query("SELECT * FROM app.company_setting WHERE setting_key = 'portal.show_ledger' AND cancelled_at IS NULL")).rows;
    expect(rows.length).toBe(1);
  });

  it('S3 다시 켜기', async () => {
    const res = await updateSettings(makeReq({
      method: 'PUT', url: '/api/v2/portal/settings', token: memberAToken, companyId: env.seed.companyAId, body: { show_ledger: true },
    }));
    expect(res.status).toBe(200);
    const meRes = await getMe(makeReq({ method: 'GET', url: '/api/v2/portal/me', token: portalToken }));
    expect((await meRes.json()).settings?.show_ledger).toBe(true);
    const activeRows = (await client.query("SELECT * FROM app.company_setting WHERE setting_key = 'portal.show_ledger' AND cancelled_at IS NULL")).rows;
    const cancelledRows = (await client.query("SELECT * FROM app.company_setting WHERE setting_key = 'portal.show_ledger' AND cancelled_at IS NOT NULL")).rows;
    expect(activeRows.length).toBe(1);
    expect(cancelledRows.length).toBe(1);
  });

  it('S4 꺼지면 원장 차단', async () => {
    await updateSettings(makeReq({
      method: 'PUT', url: '/api/v2/portal/settings', token: memberAToken, companyId: env.seed.companyAId, body: { show_ledger: false },
    }));
    const res = await getLedger(makeReq({ method: 'GET', url: '/api/v2/portal/ledger', token: portalToken }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code || body.error?.code).toBe('PORTAL_LEDGER_HIDDEN');
    const summaryRes = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: portalToken }));
    expect(summaryRes.status).toBe(200);
    await updateSettings(makeReq({
      method: 'PUT', url: '/api/v2/portal/settings', token: memberAToken, companyId: env.seed.companyAId, body: { show_ledger: true },
    }));
  });

  it('S5 읽기전용 설정 거부', async () => {
    const beforeRows = (await client.query("SELECT COUNT(*)::int AS cnt FROM app.company_setting WHERE setting_key = 'portal.show_ledger' AND cancelled_at IS NULL")).rows[0].cnt;
    const res = await updateSettings(makeReq({
      method: 'PUT', url: '/api/v2/portal/settings', token: readOnlyToken, companyId: env.seed.companyAId, body: { show_ledger: true },
    }));
    expect(res.status).toBe(403);
    const afterRows = (await client.query("SELECT COUNT(*)::int AS cnt FROM app.company_setting WHERE setting_key = 'portal.show_ledger' AND cancelled_at IS NULL")).rows[0].cnt;
    expect(afterRows).toBe(beforeRows);
  });

  it('O1 전표 없는 미결 제외', async () => {
    const partyO1Id = crypto.randomUUID();
    await client.query("INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES ($1, $2, 'PT-O1', 'O1거래처', 'O1거래처')", [partyO1Id, env.seed.companyAId]);
    const authUserO1 = crypto.randomUUID();
    const tokenO1 = await createTestToken(authUserO1);
    await client.query("INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status) VALUES ($1, $2, $3, $4, 'ACTIVE')", [crypto.randomUUID(), env.seed.companyAId, partyO1Id, authUserO1]);
    await client.query('ALTER TABLE app.journal_entry DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line DISABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');
    const today = toKstDateString();
    await insertLedgerItem({ docNo: 'SO-O1-POSTED', date: today, jeStatus: 'POSTED', oiStatus: 'OPEN', ledgerSide: 'AR', amt: 100000, partyId: partyO1Id });
    await client.query("INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES ($1, $2, $3, $4, $5, 'AR', 40000, 'OPEN')", [crypto.randomUUID(), env.seed.companyAId, partyO1Id, crypto.randomUUID(), env.seed.arAccountId]);
    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_line ENABLE TRIGGER ALL');
    await client.query('ALTER TABLE app.journal_entry ENABLE TRIGGER ALL');
    const sumRes = await getSummary(makeReq({ method: 'GET', url: '/api/v2/portal/summary', token: tokenO1 }));
    expect(sumRes.status).toBe(200);
    const sumBody = await sumRes.json();
    expect(sumBody.receivable_balance).toBe(100000);
    const ledRes = await getLedger(makeReq({ method: 'GET', url: `/api/v2/portal/ledger?to=${today}`, token: tokenO1 }));
    expect(ledRes.status).toBe(200);
    const ledBody = await ledRes.json();
    const lastBal = ledBody.entries?.length > 0 ? ledBody.entries[ledBody.entries.length - 1].balance : ledBody.opening_balance;
    expect(sumBody.receivable_balance).toBe(lastBal);
  });
});
