import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { Client } from 'pg';
import { createFinanceEnv, destroyFinanceEnv, type FinanceEnv } from './fixtures/w4_f_env';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { GET as getJournalEntries } from '../../src/app/api/v2/journal-entries/route';

describe('w4_jev2_branch_scope - 전표 v2 지점 범위 RLS 격리 검증', () => {
  let env: FinanceEnv;
  let branchB1Id: string, branchB2Id: string;
  let entryB1Id: string, entryB2Id: string, entryNullId: string;
  let tokenB1: string, tokenCompanyWide: string;
  let userB1Id: string, userB2Id: string, userNoBranchId: string;

  beforeAll(async () => {
    env = await createFinanceEnv();
    const companyId = env.seed.companyAId;
    const taxUnitId = env.seed.taxUnitAId;

    branchB1Id = crypto.randomUUID();
    branchB2Id = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name, status) VALUES
       ($1, $2, $3, 'BR_TEST_B1', '지점B1', 'ACTIVE'),
       ($4, $2, $3, 'BR_TEST_B2', '지점B2', 'ACTIVE')`,
      [branchB1Id, companyId, taxUnitId, branchB2Id]
    );

    entryB1Id = crypto.randomUUID();
    entryB2Id = crypto.randomUUID();
    entryNullId = crypto.randomUUID();

    const insertJournal = async (id: string, branchId: string | null, docNo: string, idemKey: string) => {
      await env.admin.query(
        `INSERT INTO app.journal_entry (
           id, company_id, branch_id, tax_unit_id, document_no, posting_date, description, status, idempotency_key
         ) VALUES ($1, $2, $3, $4, $5, '2026-02-01', '테스트 분개', 'DRAFT', $6)`,
        [id, companyId, branchId, taxUnitId, docNo, idemKey]
      );
      await env.admin.query(
        `INSERT INTO app.journal_line (
           id, company_id, journal_entry_id, line_no, account_id, base_debit_amount, base_credit_amount
         ) VALUES
           ($1, $2, $3, 1, $4, 10000, 0),
           ($5, $2, $3, 2, $6, 0, 10000)`,
        [crypto.randomUUID(), companyId, id, env.accounts.cashId, crypto.randomUUID(), env.accounts.equityId]
      );
    };

    await insertJournal(entryB1Id, branchB1Id, 'JE-TEST-B1-001', 'idem-je-test-b1');
    await insertJournal(entryB2Id, branchB2Id, 'JE-TEST-B2-001', 'idem-je-test-b2');
    await insertJournal(entryNullId, null, 'JE-TEST-NULL-001', 'idem-je-test-null');

    const createMember = async (scopeType: 'BRANCH' | 'COMPANY' | 'NONE', scopeId: string | null = null) => {
      const authUserId = crypto.randomUUID();
      const memberId = crypto.randomUUID();
      await env.admin.query(
        `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, $4)`,
        [memberId, companyId, authUserId, `user-${scopeType}-${scopeId || 'all'}`]
      );
      await env.admin.query(
        `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
        [crypto.randomUUID(), companyId, memberId]
      );
      if (scopeType === 'COMPANY') {
        await env.admin.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
           VALUES ($1, $2, $3, 'read', 'journal_entry', 'COMPANY', NULL, clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), companyId, memberId]
        );
      } else if (scopeType === 'BRANCH') {
        await env.admin.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
           VALUES ($1, $2, $3, 'read', 'journal_entry', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), companyId, memberId, scopeId]
        );
      }
      return { token: await createTestToken(authUserId), userId: authUserId };
    };

    const m1 = await createMember('BRANCH', branchB1Id);
    tokenB1 = m1.token;
    userB1Id = m1.userId;
    const m2 = await createMember('BRANCH', branchB2Id);
    userB2Id = m2.userId;
    const mc = await createMember('COMPANY');
    tokenCompanyWide = mc.token;
    const md = await createMember('NONE');
    userNoBranchId = md.userId;
  });

  afterAll(async () => { await destroyFinanceEnv(env); });

  it('(c) 회사 전체 권한 구성원은 GET /api/v2/journal-entries 호출 시 3건 모두 조회', async () => {
    const req = new Request('http://localhost/api/v2/journal-entries', {
      method: 'GET',
      headers: { authorization: `Bearer ${tokenCompanyWide}`, 'x-company-id': env.seed.companyAId },
    });
    const res = await getJournalEntries(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    const ids = (body.items || []).map((it: any) => it.id).sort();
    expect(ids).toHaveLength(3);
    expect(ids).toEqual([entryB1Id, entryB2Id, entryNullId].sort());
  });

  const queryRlsEntries = async (userId: string) => {
    const appClient = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.database });
    await appClient.connect();
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [userId, env.seed.companyAId]);
      const res = await appClient.query(
        `SELECT id FROM app.journal_entry WHERE company_id = $1 AND cancelled_at IS NULL`,
        [env.seed.companyAId]
      );
      return res.rows.map(r => r.id).sort();
    } finally {
      await appClient.query('ROLLBACK');
      await appClient.end();
    }
  };

  it('(a) DB RLS 검증: 허용 지점이 [B1] 뿐인 구성원 (begin_request) → B1 분개와 지점 없는 분개만 조회', async () => {
    const ids = await queryRlsEntries(userB1Id);
    expect(ids).toHaveLength(2);
    expect(ids).toEqual([entryB1Id, entryNullId].sort());
  });

  it('(b) DB RLS 검증: 허용 지점이 [B2] 뿐인 구성원 (begin_request) → B2 분개와 지점 없는 분개만 조회', async () => {
    const ids = await queryRlsEntries(userB2Id);
    expect(ids).toHaveLength(2);
    expect(ids).toEqual([entryB2Id, entryNullId].sort());
  });

  it('(d) DB RLS 검증: 허용 지점이 비어 있고 회사 전체 권한도 없는 구성원 → 지점 없는 분개만 조회', async () => {
    const ids = await queryRlsEntries(userNoBranchId);
    expect(ids).toHaveLength(1);
    expect(ids).toEqual([entryNullId]);
  });

  it('HTTP 라우트 특성 검증: 지점 사용자 호출 시 can() 및 read.ts 필터링 거동', async () => {
    const noBranchReq = new Request('http://localhost/api/v2/journal-entries', {
      method: 'GET',
      headers: { authorization: `Bearer ${tokenB1}`, 'x-company-id': env.seed.companyAId },
    });
    const resNoBranch = await getJournalEntries(noBranchReq);
    expect(resNoBranch.status).toBe(403);

    const branchReq = new Request('http://localhost/api/v2/journal-entries', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${tokenB1}`,
        'x-company-id': env.seed.companyAId,
        'x-branch-id': branchB1Id,
      },
    });
    const resBranch = await getJournalEntries(branchReq);
    expect(resBranch.status).toBe(200);
    const body = await resBranch.json();
    const ids = (body.items || []).map((it: any) => it.id);
    expect(ids).toEqual([entryB1Id]);
  });
});
