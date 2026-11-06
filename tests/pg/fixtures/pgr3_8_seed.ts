import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, setupAuthEnv } from './pgr3_0_fixture';

export interface R8Env {
  testDbName: string;
  seed: SeedData;
  readOnlyAuthId: string;
  ids: Record<string, string>;
}

const uid = () => crypto.randomUUID();

const allResourceTypes = [
  'board', 'board_post', 'calendar_event', 'calendar_participant', 'meeting',
  'message_thread', 'message', 'message_read', 'collaboration_task', 'doc_folder',
  'doc_document', 'doc_version', 'notification_inbox', 'device_token',
  'helpdesk_ticket', 'helpdesk_comment', 'helpdesk_assignment', 'helpdesk_faq',
  'warranty_contract', 'service_ticket', 'service_visit', 'service_part_usage',
  'service_charge', 'rental_asset', 'rental_contract', 'rental_billing_schedule',
  'rental_invoice_link', 'rental_deposit', 'ehs_incident', 'ehs_risk',
  'ehs_inspection', 'ehs_review', 'ehs_action',
];

async function withRetry<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      const msg = err instanceof Error ? err.message : '';
      if (!/tuple concurrently updated|concurrent|already exists/i.test(msg))
        throw err;
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
    }
  }
  throw last;
}

async function dropDb(name: string) {
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
}

async function seedR8Parents(
  c: Client,
  s: SeedData
): Promise<Record<string, string>> {
  const ids = {
    folder: uid(),
    equipment: uid(),
    rental_asset: uid(),
    warranty_contract: uid(),
    rental_contract: uid(),
    service_ticket: uid(),
    helpdesk_ticket: uid(),
    ehs_incident: uid(),
    device_token: uid(),
  };
  const co = s.companyAId;

  await c.query(
    `INSERT INTO app.doc_folder (id, company_id, folder_name, folder_path, status)
     VALUES ($1, $2, '기본문서함', '/기본문서함', 'ACTIVE')`,
    [ids.folder, co]
  );

  await c.query(
    `INSERT INTO app.equipment (id, company_id, code, name, equipment_type, status)
     VALUES ($1, $2, 'EQ-PGR38', '테스트설비', 'MACHINE', 'ACTIVE')`,
    [ids.equipment, co]
  );

  await c.query(
    `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status)
     VALUES ($1, $2, 'RA-SEED-01', $3, 'AVAILABLE')`,
    [ids.rental_asset, co, s.itemId]
  );

  await c.query(
    `INSERT INTO app.warranty_contract (id, company_id, party_id, item_id, starts_on, ends_on, terms_snapshot, status)
     VALUES ($1, $2, $3, $4, '2026-01-01', '2027-01-01', '{"terms":"standard"}', 'ACTIVE')`,
    [ids.warranty_contract, co, s.partyId, s.itemId]
  );

  await c.query(
    `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status)
     VALUES ($1, $2, 'RC-SEED-01', $3, $4, '2026-01-01', 'MONTHLY', 100000, 'DRAFT')`,
    [ids.rental_contract, co, s.partyId, ids.rental_asset]
  );

  await c.query(
    `INSERT INTO app.service_ticket (id, company_id, ticket_no, party_id, item_id, subject, status)
     VALUES ($1, $2, 'ST-SEED-01', $3, $4, '시드티켓', 'RECEIVED')`,
    [ids.service_ticket, co, s.partyId, s.itemId]
  );

  await c.query(
    `INSERT INTO app.helpdesk_ticket (id, company_id, ticket_no, requester_id, subject, priority, status)
     VALUES ($1, $2, 'HT-SEED-01', $3, '시드헬프데스크', 'NORMAL', 'OPEN')`,
    [ids.helpdesk_ticket, co, s.memberAId]
  );

  await c.query(
    `INSERT INTO app.ehs_incident (id, company_id, incident_no, occurred_at, severity, description, status)
     VALUES ($1, $2, 'INC-SEED-01', clock_timestamp(), 'LOW', '시드사고', 'REPORTED')`,
    [ids.ehs_incident, co]
  );

  await c.query(
    `INSERT INTO app.device_token (id, company_id, member_id, device_type, token, status)
     VALUES ($1, $2, $3, 'WEB', 'secret-fcm-token-1234', 'ACTIVE')`,
    [ids.device_token, co, s.memberAId]
  );

  return ids;
}

export async function initR8Db(): Promise<R8Env> {
  await setupAuthEnv();
  return withRetry(async () => {
    const testDbName = `cobil_pgtest_r8_${crypto.randomBytes(4).toString('hex')}`;
    setPool({ database: testDbName });
    await dropDb(testDbName);

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    try {
      await migrate({ database: testDbName, pgConfig: adminConfig });
    } catch (err) {
      await dropDb(testDbName);
      throw err;
    }

    const c = new Client({ ...adminConfig, database: testDbName });
    await c.connect();
    const seed = await seedTestData(c);
    const ids = await seedR8Parents(c, seed);

    const actions = ['create', 'read', 'update', 'cancel', 'approve'];
    for (const rt of allResourceTypes) {
      for (const act of actions) {
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [uid(), seed.companyAId, seed.memberAId, act, rt]
        );
      }
    }

    const readOnlyAuthId = uid();
    const roMember = uid();
    await c.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
       VALUES ($1, $2, $3, '읽기전용', 'ACTIVE')`,
      [roMember, seed.companyAId, readOnlyAuthId]
    );
    await c.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [uid(), seed.companyAId, roMember]
    );
    for (const rt of ['doc_document', 'helpdesk_ticket', 'rental_contract']) {
      await c.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, 'read', $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [uid(), seed.companyAId, roMember, rt]
      );
    }

    await c.end();
    return { testDbName, seed, readOnlyAuthId, ids };
  });
}

export async function cleanupR8Db(name?: string): Promise<void> {
  await closePool();
  if (name) await dropDb(name);
}

export async function countRows(env: R8Env, table: string): Promise<number> {
  const c = new Client({ ...adminConfig, database: env.testDbName });
  await c.connect();
  const r = await c.query(`SELECT count(*)::int AS n FROM app.${table}`);
  await c.end();
  return r.rows[0].n;
}
