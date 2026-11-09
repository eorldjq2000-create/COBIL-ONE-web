import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { cancelRow, create, expectOtherCompanyHidden, expectReadOnly, expectWriteGuards, makeActors, runLifecycle, type Actors } from './fixtures/pgr3_5_flow';
import { readOnlyTables, seedJournalLines, seedQualitySpec, taxInvoiceBody } from './fixtures/pgr3_5_seed';
import { requestResource } from './fixtures/pgr3_5_api';
import { POST as journalPost } from '../../src/app/api/v2/journal-entries/route';
import { POST as journalConfirmPost } from '../../src/app/api/v2/journal-entries/[id]/confirm/route';
import { POST as taxInvoicePost } from '../../src/app/api/v2/finance/tax-invoices/route';

const readOnlyMap: Record<string, string> = {
  quality_result: 'quality-results',
  accounting_period: 'accounting-periods',
  journal_line: 'journal-lines',
  open_item: 'open-items',
  open_item_allocation: 'open-item-allocations',
  exchange_rate_snapshot: 'exchange-rate-snapshots',
  tax_invoice_line: 'tax-invoice-lines',
  tax_transmission_attempt: 'tax-transmission-attempts',
  vat_return_line: 'vat-return-lines',
};

describe('PGR3-5: 품질·회계·세무 대표 문서 흐름 시험', () => {
  let env: TestEnv;
  let admin: Client;
  let actors: Actors;

  beforeAll(async () => {
    env = await initQualityFinanceDb();
    registerQualityFinance();
    admin = await openQualityFinanceAdmin(env);
    actors = await makeActors(env);
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('14절 품질 대표 문서: quality-inspections 생명주기 및 가드', async () => {
    const specId = await seedQualitySpec(admin, env.seed);
    const body = { quality_spec_id: specId, source_type: 'PO', source_id: env.seed.partyId, lot_id: null };
    await expectWriteGuards(env, actors, 'quality-inspections', 'quality_inspection', body);

    const { id } = await runLifecycle(env, actors, {
      resource: 'quality-inspections',
      documentPrefix: 'QI',
      body,
      patch: { lot_id: null },
      from: 'PLANNED',
      to: 'IN_PROGRESS',
      badTo: 'PLANNED',
    });
    await expectOtherCompanyHidden(env, actors, 'quality-inspections', id);
    const cancelled = await cancelRow(env, actors.token, 'quality-inspections', id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.json.cancelled_at).toBeDefined();
  });

  it('15절 회계 대표 문서: journal-entries 생명주기 및 가드 (범용 405 차단 + 전용 경로 생명주기)', async () => {
    // 1) 범용 쓰기 차단 (405 + 부수효과 0)
    await expectReadOnly(env, actors, 'journal-entries', 'journal_entry');

    // 2) 전용 경로로 같은 흐름: 생성(DRAFT, document_no) -> 확정(POSTED) -> 목록 -> 타회사 은닉 -> DRAFT 취소
    const journalRes = await journalPost(makeReq({
      method: 'POST',
      url: '/api/v2/journal-entries',
      token: actors.token,
      companyId: env.seed.companyAId,
      body: {
        header: {
          posting_date: '2026-11-09',
          description: 'PGR3-5 시험 전표',
        },
        lines: [
          { account_id: env.seed.arAccountId, base_debit_amount: '1100', base_credit_amount: '0' },
          { account_id: env.seed.revAccountId, base_debit_amount: '0', base_credit_amount: '1000' },
          { account_id: env.seed.vatAccountId, base_debit_amount: '0', base_credit_amount: '100' },
        ],
      },
    }));
    expect(journalRes.status).toBe(201);
    const journal = await journalRes.json();
    expect(journal.status).toBe('DRAFT');
    expect(journal.document_no).toMatch(/^JRN/);

    const confirmRes = await journalConfirmPost(makeReq({
      method: 'POST',
      url: `/api/v2/journal-entries/${journal.id}/confirm`,
      token: actors.token,
      companyId: env.seed.companyAId,
      body: { row_version: journal.row_version },
    }), { params: Promise.resolve({ id: journal.id }) });
    expect(confirmRes.status).toBe(200);
    expect((await confirmRes.json()).status).toBe('POSTED');

    await expectOtherCompanyHidden(env, actors, 'journal-entries', journal.id);

    // 전표는 POSTED 확정 후 DB 트리거로 수정이 차단되므로 DRAFT 상태에서 취소를 검증한다.
    const draftRes = await journalPost(makeReq({
      method: 'POST',
      url: '/api/v2/journal-entries',
      token: actors.token,
      companyId: env.seed.companyAId,
      body: {
        header: {
          posting_date: '2026-11-09',
          description: 'PGR3-5 취소 시험 전표',
        },
        lines: [
          { account_id: env.seed.arAccountId, base_debit_amount: '1000', base_credit_amount: '0' },
          { account_id: env.seed.revAccountId, base_debit_amount: '0', base_credit_amount: '1000' },
        ],
      },
    }));
    expect(draftRes.status).toBe(201);
    const draftId: string = (await draftRes.json()).id;
    // 범용 취소 경로 호출 시 readOnly 자원이므로 405 차단 (부수효과 0)
    const cancelled = await cancelRow(env, actors.token, 'journal-entries', draftId);
    expect(cancelled.status).toBe(405);
  });

  it('16절 세무 대표 문서: tax-invoices 생명주기, 민감 열 숨김 및 가드 (범용 405 차단 + 전용 경로 생명주기)', async () => {
    // 1) 범용 쓰기 차단 (405 + 부수효과 0)
    await expectReadOnly(env, actors, 'tax-invoices', 'tax_invoice');

    // 세무 코드 및 고객사 거래처 준비
    const customerPartyId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, 'CUST-P5', 'P5 고객사', 'p5 고객사', 'ACTIVE')`,
      [customerPartyId, env.seed.companyAId]
    );

    const taxCodeId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
       VALUES ($1, $2, 'VAT10_P5', '부가세 10%', 0.100000, true, '2020-01-01', 'MANUAL')`,
      [taxCodeId, env.seed.companyAId]
    );

    // 2) 전용 경로로 같은 흐름: 생성(SAVE, DRAFT) -> 목록/단건 조회 -> 민감 열 숨김 -> 취소
    const saveReq = makeReq({
      method: 'POST',
      url: '/api/v2/finance/tax-invoices',
      token: actors.token,
      companyId: env.seed.companyAId,
      body: {
        action: 'SAVE',
        issue_date: '2026-11-09',
        supplier_party_id: env.seed.partyId,
        customer_party_id: customerPartyId,
        tax_code_id: taxCodeId,
        vat_direction: 'SALES',
        vat_tax_type: 'TAXABLE',
        lines: [{ description: '소프트웨어 용역', quantity: '1', unit_price_krw: '100000' }],
      },
    });
    saveReq.headers.set('x-branch-id', env.seed.branchAId);
    const saveRes = await taxInvoicePost(saveReq);
    expect(saveRes.status).toBe(201);
    const created = await saveRes.json();
    expect(created.status).toBe('DRAFT');
    expect(created.document_no).toMatch(/^TI/);
    expect(created.legal_snapshot).toBeUndefined();

    const id = created.id;
    const listRes = await (await requestResource(env, { resource: 'tax-invoices', token: actors.token })).json();
    const row = listRes.rows.find((item: { id: string }) => item.id === id);
    expect(row.legal_snapshot).toBeUndefined();

    const detailRes = await (await requestResource(env, { resource: 'tax-invoices', token: actors.token, id })).json();
    expect(detailRes.legal_snapshot).toBeUndefined();

    await expectOtherCompanyHidden(env, actors, 'tax-invoices', id);

    // 전용 경로 취소
    const cancelReq = makeReq({
      method: 'POST',
      url: '/api/v2/finance/tax-invoices',
      token: actors.token,
      companyId: env.seed.companyAId,
      body: {
        action: 'CANCEL',
        invoice_id: id,
        row_version: created.row_version,
        reason: '세금계산서 취소',
      },
    });
    cancelReq.headers.set('x-branch-id', env.seed.branchAId);
    const cancelRes = await taxInvoicePost(cancelReq);
    expect(cancelRes.status).toBe(201);
    expect((await cancelRes.json()).status).toBe('CANCELLED');
  });

  it('readOnly 자원은 POST 405 (READ_ONLY_RESOURCE) 이고 쓰기 0', async () => {
    for (const table of readOnlyTables) {
      const resource = readOnlyMap[table];
      expect(resource, `readOnly 매핑: ${table}`).toBeDefined();
      await expectReadOnly(env, actors, resource, table);
    }
  });
});
