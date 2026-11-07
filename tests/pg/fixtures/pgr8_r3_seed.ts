import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, createTestToken } from './pgr3_0_fixture';
import { seedTestData, SeedData } from './seed';

export interface Pgr8R3Env {
  testDbName: string;
  seed: SeedData;
  tokenA: string;
  tokenB: string;
  ids: {
    boardA: string;
    boardB: string;
    calEventA: string;
    calEventB: string;
    rentalAssetA: string;
    rentalAssetB: string;
  };
}

const uid = () => crypto.randomUUID();

export async function initPgr8R3Db(): Promise<Pgr8R3Env> {
  const testDbName = `cobil_pgr8_r3_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${testDbName}`);
  await admin.end();

  try {
    await migrate({ database: testDbName, pgConfig: adminConfig });
  } catch (err) {
    const cleanAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await cleanAdmin.connect();
    await cleanAdmin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await cleanAdmin.end();
    throw err;
  }

  const client = new Client({ ...adminConfig, database: testDbName });
  await client.connect();
  const seed = await seedTestData(client);

  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = [
    'board',
    'board_post',
    'helpdesk_ticket',
    'helpdesk_comment',
    'rental_asset',
    'rental_contract',
    'meeting',
    'system_notice',
    'calendar_event',
  ];

  for (const rt of rTypes) {
    for (const act of actions) {
      await client.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [uid(), seed.companyAId, seed.memberAId, act, rt]
      );
      await client.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [uid(), seed.companyBId, seed.memberBId, act, rt]
      );
    }
  }

  const ids = {
    boardA: uid(),
    boardB: uid(),
    calEventA: uid(),
    calEventB: uid(),
    rentalAssetA: uid(),
    rentalAssetB: uid(),
  };

  await client.query(
    `INSERT INTO app.board (id, company_id, code, name, visibility, status) VALUES
     ($1, $2, 'NOTICE_A', '전사공지A', 'PUBLIC', 'ACTIVE'),
     ($3, $4, 'NOTICE_B', '전사공지B', 'PUBLIC', 'ACTIVE')`,
    [ids.boardA, seed.companyAId, ids.boardB, seed.companyBId]
  );

  await client.query(
    `INSERT INTO app.calendar_event (id, company_id, organizer_id, title, starts_at, ends_at, visibility, status) VALUES
     ($1, $2, $3, '일정A', clock_timestamp(), clock_timestamp() + interval '1 hour', 'PUBLIC', 'CONFIRMED'),
     ($4, $5, $6, '일정B', clock_timestamp(), clock_timestamp() + interval '1 hour', 'PUBLIC', 'CONFIRMED')`,
    [ids.calEventA, seed.companyAId, seed.memberAId, ids.calEventB, seed.companyBId, seed.memberBId]
  );

  await client.query(
    `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
     ($1, $2, 'AST-A-01', $3, 'AVAILABLE'),
     ($4, $5, 'AST-B-01', $6, 'AVAILABLE')`,
    [ids.rentalAssetA, seed.companyAId, seed.itemId, ids.rentalAssetB, seed.companyBId, seed.itemId]
  );

  await client.end();
  setPool({ database: testDbName });

  const tokenA = await createTestToken(seed.userAId);
  const tokenB = await createTestToken(seed.userBId);

  return { testDbName, seed, tokenA, tokenB, ids };
}

export async function cleanupPgr8R3Db(dbName?: string): Promise<void> {
  await closePool();
  if (!dbName) return;
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.end();
}
