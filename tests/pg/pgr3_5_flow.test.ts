import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { cancelRow, create, expectOtherCompanyHidden, expectReadOnly, expectWriteGuards, makeActors, runLifecycle, type Actors } from './fixtures/pgr3_5_flow';
import { readOnlyTables, seedJournalLines, seedQualitySpec, taxInvoiceBody } from './fixtures/pgr3_5_seed';
import { requestResource } from './fixtures/pgr3_5_api';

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

  it('15절 회계 대표 문서: journal-entries 생명주기 및 가드', async () => {
    const body = {
      posting_date: '2026-11-07',
      description: 'PGR3-5 시험 전표',
      idempotency_key: crypto.randomUUID(),
    };
    await expectWriteGuards(env, actors, 'journal-entries', 'journal_entry', body);

    const { id } = await runLifecycle(env, actors, {
      resource: 'journal-entries',
      documentPrefix: 'JRN',
      body,
      from: 'DRAFT',
      to: 'POSTED',
      badTo: 'DRAFT',
      beforeTransition: async (journalId) => {
        await seedJournalLines(admin, env.seed, journalId);
      },
    });
    await expectOtherCompanyHidden(env, actors, 'journal-entries', id);

    // 전표는 POSTED 확정 후 DB 트리거로 수정이 차단되므로 DRAFT 상태에서 취소를 검증한다.
    const draftRes = await create(env, actors.token, 'journal-entries', {
      ...body,
      idempotency_key: crypto.randomUUID(),
    });
    expect(draftRes.status).toBe(201);
    const draftId: string = draftRes.json.id;
    const cancelled = await cancelRow(env, actors.token, 'journal-entries', draftId);
    expect(cancelled.status).toBe(200);
    expect(cancelled.json.cancelled_at).toBeDefined();
  });

  it('16절 세무 대표 문서: tax-invoices 생명주기, 민감 열 숨김 및 가드', async () => {
    const body = taxInvoiceBody(env.seed);
    await expectWriteGuards(env, actors, 'tax-invoices', 'tax_invoice', body);

    const { id, created } = await runLifecycle(env, actors, {
      resource: 'tax-invoices',
      documentPrefix: 'TI',
      body,
      from: 'DRAFT',
      to: 'ISSUED',
      badTo: 'DRAFT',
    });
    expect(created.legal_snapshot).toBeUndefined();

    const listRes = await (await requestResource(env, { resource: 'tax-invoices', token: actors.token })).json();
    const row = listRes.rows.find((item: { id: string }) => item.id === id);
    expect(row.legal_snapshot).toBeUndefined();

    const detailRes = await (await requestResource(env, { resource: 'tax-invoices', token: actors.token, id })).json();
    expect(detailRes.legal_snapshot).toBeUndefined();

    await expectOtherCompanyHidden(env, actors, 'tax-invoices', id);
    const cancelled = await cancelRow(env, actors.token, 'tax-invoices', id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.json.cancelled_at).toBeDefined();
  });

  it('readOnly 자원은 POST 405 (READ_ONLY_RESOURCE) 이고 쓰기 0', async () => {
    for (const table of readOnlyTables) {
      const resource = readOnlyMap[table];
      expect(resource, `readOnly 매핑: ${table}`).toBeDefined();
      await expectReadOnly(env, actors, resource, table);
    }
  });
});
