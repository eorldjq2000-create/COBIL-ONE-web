import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, createTestToken, makeReq } from './pgr3_0_fixture';
import { POST as submitRoute } from '../../../src/app/api/v2/engines/approval/submit/route';
import { POST as actRoute } from '../../../src/app/api/v2/engines/approval/act/route';
import { GET as inboxRoute } from '../../../src/app/api/v2/engines/approval/inbox/route';
import { POST as transitionRoute } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { PATCH as patchRoute } from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { registerResources } from '../../../src/server/resources/registry';
import { hrapprovalResources } from '../../../src/server/resources/domains/hr_approval';

export function registerHrApproval(): void {
  try { registerResources(hrapprovalResources); } catch { /* ignore if already registered */ }
}

export interface ApprovalEnv {
  testDbName: string;
  admin: Client;
  seed: SeedData;
  userBId: string;
  memberBId: string;
  userCId: string;
  memberCId: string;
  userDId: string;
  memberDId: string;
  orgUnitHeadId: string;
  orgUnitSubId: string;
  tokenA: string;
  tokenB: string;
  tokenC: string;
  tokenD: string;
  tokenNoPerm: string;
}

export async function initApprovalDb(): Promise<ApprovalEnv> {
  const testDbName = `cobil_pgtest_apr_${crypto.randomBytes(6).toString('hex')}`;
  const bootstrap = new Client({ ...adminConfig, database: 'postgres' });
  await bootstrap.connect();
  try { await bootstrap.query(`CREATE DATABASE ${testDbName}`); }
  finally { await bootstrap.end(); }

  await migrate({ database: testDbName, pgConfig: adminConfig });
  const admin = new Client({ ...adminConfig, database: testDbName });
  await admin.connect();
  const seed = await seedTestData(admin);

  const userBId = crypto.randomUUID();
  const memberBId = crypto.randomUUID();
  const userCId = crypto.randomUUID();
  const memberCId = crypto.randomUUID();
  const userDId = crypto.randomUUID();
  const memberDId = crypto.randomUUID();
  const orgUnitHeadId = crypto.randomUUID();
  const orgUnitSubId = crypto.randomUUID();

  await admin.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name, role_code) VALUES
     ($1, $2, $3, '멤버B', 'STAFF'),
     ($4, $5, $6, '멤버C', 'MANAGER'),
     ($7, $8, $9, '멤버D', 'STAFF')`,
    [memberBId, seed.companyAId, userBId, memberCId, seed.companyAId, userCId, memberDId, seed.companyAId, userDId]
  );
  await admin.query(
    `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES
     ($1, $2, $3, CURRENT_DATE, 'ACTIVE'),
     ($4, $5, $6, CURRENT_DATE, 'ACTIVE'),
     ($7, $8, $9, CURRENT_DATE, 'ACTIVE')`,
    [
      crypto.randomUUID(), seed.companyAId, memberBId,
      crypto.randomUUID(), seed.companyAId, memberCId,
      crypto.randomUUID(), seed.companyAId, memberDId
    ]
  );

  // 상위 조직 (장: memberC) 및 하위 조직 (장: memberB)
  await admin.query(
    `INSERT INTO app.org_unit (id, company_id, parent_id, code, name, head_member_id) VALUES
     ($1, $2, null, 'ORG_HEAD', '본부', $3),
     ($4, $2, $1, 'ORG_SUB', '팀', $5)`,
    [orgUnitHeadId, seed.companyAId, memberCId, orgUnitSubId, memberBId]
  );

  // 요청자 memberA의 소속 조직을 ORG_SUB로 설정
  await admin.query(
    `UPDATE app.membership SET org_unit_id = $1 WHERE company_id = $2 AND member_id = $3`,
    [orgUnitSubId, seed.companyAId, seed.memberAId]
  );

  setPool({ database: testDbName });
  return {
    testDbName, admin, seed,
    userBId, memberBId, userCId, memberCId, userDId, memberDId,
    orgUnitHeadId, orgUnitSubId,
    tokenA: await createTestToken(seed.userAId),
    tokenB: await createTestToken(userBId),
    tokenC: await createTestToken(userCId),
    tokenD: await createTestToken(userDId),
    tokenNoPerm: await createTestToken(seed.userNoPermId),
  };
}

export async function closeApprovalDb(env?: ApprovalEnv) {
  await closePool();
  await env?.admin.end();
  if (!env) return;
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  try { await admin.query(`DROP DATABASE ${env.testDbName} WITH (FORCE)`); }
  finally { await admin.end(); }
}

async function parseRes(res: Response) {
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

export async function callSubmit(env: ApprovalEnv, body: unknown, token = env.tokenA, idemKey?: string) {
  const req = makeReq({ method: 'POST', url: '/api/v2/engines/approval/submit', token, companyId: env.seed.companyAId, body, idemKey });
  return parseRes(await submitRoute(req));
}

export async function callAct(env: ApprovalEnv, body: unknown, token = env.tokenB, idemKey?: string) {
  const req = makeReq({ method: 'POST', url: '/api/v2/engines/approval/act', token, companyId: env.seed.companyAId, body, idemKey });
  return parseRes(await actRoute(req));
}

export async function callInbox(env: ApprovalEnv, token = env.tokenB) {
  const req = makeReq({ method: 'GET', url: '/api/v2/engines/approval/inbox', token, companyId: env.seed.companyAId });
  return parseRes(await inboxRoute(req));
}

export async function callGenericTransition(env: ApprovalEnv, instanceId: string, from: string, to: string, token = env.tokenA) {
  const req = makeReq({
    method: 'POST',
    url: `/api/v2/r/approval-instances/${instanceId}/transition`,
    token, companyId: env.seed.companyAId,
    body: { from, to },
  });
  return parseRes(await transitionRoute(req, { params: Promise.resolve({ resource: 'approval-instances', id: instanceId }) }));
}

export async function callGenericPatch(env: ApprovalEnv, instanceId: string, body: unknown) {
  const req = makeReq({
    method: 'PATCH', url: `/api/v2/r/approval-instances/${instanceId}`,
    token: env.tokenA, companyId: env.seed.companyAId, body,
  });
  return parseRes(await patchRoute(req, {
    params: Promise.resolve({ resource: 'approval-instances', id: instanceId }),
  }));
}
