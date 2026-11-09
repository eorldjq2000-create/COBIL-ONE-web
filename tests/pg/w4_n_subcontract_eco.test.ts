import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as eco } from '../../src/app/api/v2/production/eco/route';
import { POST as subcontract } from '../../src/app/api/v2/production/subcontract/route';
import { closeW4, initW4, request, type W4Env } from './fixtures/w4_n_env';

describe('W4 subcontracting and ECO workflow HTTP + PostgreSQL', () => {
  let env: W4Env;
  let fileId: string;
  beforeAll(async () => {
    env = await initW4();
    fileId = randomUUID();
    await env.db.query(`INSERT INTO app.file_object
      (id, company_id, branch_id, bucket, object_key, original_name, mime_type, size_bytes, status)
      VALUES ($1,$2,$3,'drawings','dwg-01.pdf','dwg-01.pdf','application/pdf',1024,'AVAILABLE')`,
      [fileId, env.seed.companyAId, env.seed.branchAId]);
  });
  afterAll(async () => { await closeW4(env); });

  it('rejects subcontract creation without purchase integration and enforces period checks', async () => {
    const subOrderId = randomUUID();
    const purchaseOrderId = randomUUID();
    const save = await subcontract(request(env, 'production/subcontract', {
      action: 'save', id: subOrderId, purchase_order_id: purchaseOrderId,
      subcontractor_id: env.seed.partyId, order_date: '2026-11-09',
      lines: [{ id: randomUUID(), purchase_order_line_id: randomUUID(), item_id: env.seed.itemId, quantity: '10' }],
    }));
    expect(save.status).toBe(503);
    expect((await save.json()).error.code).toBe('SUBCONTRACT_PURCHASE_LINK_NOT_INTEGRATED');

    const closed = await subcontract(request(env, 'production/subcontract', {
      action: 'save', id: randomUUID(), purchase_order_id: purchaseOrderId,
      subcontractor_id: env.seed.partyId, order_date: '2019-01-01',
      lines: [{ id: randomUUID(), purchase_order_line_id: randomUUID(), item_id: env.seed.itemId, quantity: '10' }],
    }));
    expect(closed.status).toBe(409);
    expect((await closed.json()).error.code).toBe('PERIOD_CLOSED');
  });

  it('verifies subcontract issue, receive and settle boundaries', async () => {
    const subOrderId = randomUUID();
    await env.db.query(`INSERT INTO app.subcontract_order
      (id, company_id, branch_id, document_no, subcontractor_id, order_date, status)
      VALUES ($1,$2,$3,'SCO-01',$4,'2026-11-09','ISSUED')`,
      [subOrderId, env.seed.companyAId, env.seed.branchAId, env.seed.partyId]);

    const issue = await subcontract(request(env, 'production/subcontract', {
      action: 'issue', id: subOrderId, row_version: '1', line_id: randomUUID(),
      source_id: randomUUID(), warehouse_id: env.seed.warehouseId, location_id: env.seed.locationId,
      lot_id: null, serial_id: null, quantity: '5', occurred_on: '2026-11-09',
    }));
    expect(issue.status).toBe(503);
    expect((await issue.json()).error.code).toBe('SUBCONTRACT_STOCK_NOT_INTEGRATED');

    const settle = await subcontract(request(env, 'production/subcontract', {
      action: 'settle', id: subOrderId, row_version: '1', settled_on: '2026-11-09',
    }));
    expect(settle.status).toBe(503);
    expect((await settle.json()).error.code).toBe('SUBCONTRACT_FINANCE_NOT_INTEGRATED');
  });

  it('validates drawing availability and creates draft ECO with auto document number', async () => {
    const missingFileId = randomUUID();
    const ecoId = randomUUID();
    const missing = await eco(request(env, 'production/eco', {
      action: 'save', id: ecoId, title: 'ECO Rev 2', effective_on: '2026-11-09',
      impacts: [{ id: randomUUID(), resource_type: 'item', resource_id: env.seed.itemId, impact: { description: 'Item spec update' } }],
      drawings: [{ id: randomUUID(), item_id: env.seed.itemId, drawing_no: 'DWG-001', revision: 'B', file_object_id: missingFileId }],
    }));
    expect(missing.status).toBe(409);
    expect((await missing.json()).error.code).toBe('DRAWING_FILE_UNAVAILABLE');

    const valid = await eco(request(env, 'production/eco', {
      action: 'save', id: ecoId, title: 'ECO Rev 2', effective_on: '2026-11-09',
      impacts: [{ id: randomUUID(), resource_type: 'item', resource_id: env.seed.itemId, impact: { description: 'Item spec update' } }],
      drawings: [{ id: randomUUID(), item_id: env.seed.itemId, drawing_no: 'DWG-001', revision: 'B', file_object_id: fileId }],
    }));
    expect(valid.status).toBe(201);
    const row = (await env.db.query('SELECT status, document_no FROM app.engineering_change_order WHERE id=$1', [ecoId])).rows[0];
    expect(row.status).toBe('DRAFT');
    expect(row.document_no).toBeTruthy();
  });

  it('progresses ECO through review and verifies approval and snapshot boundaries', async () => {
    const ecoId = randomUUID();
    await eco(request(env, 'production/eco', {
      action: 'save', id: ecoId, title: 'ECO Approval Flow', effective_on: '2026-11-09',
      impacts: [{ id: randomUUID(), resource_type: 'item', resource_id: env.seed.itemId, impact: { description: 'Impact detail' } }],
      drawings: [],
    }));

    const rev = await eco(request(env, 'production/eco', {
      action: 'review', id: ecoId, row_version: '1',
    }));
    expect(rev.status).toBe(201);
    const revRow = await rev.json();
    expect(revRow.status).toBe('IMPACT_REVIEW');

    const app = await eco(request(env, 'production/eco', {
      action: 'approve', id: ecoId, row_version: revRow.row_version, approval_id: randomUUID(),
    }));
    expect(app.status).toBe(503);
    expect((await app.json()).error.code).toBe('APPROVAL_VERSION_NOT_INTEGRATED');

    const unapprovedApply = await eco(request(env, 'production/eco', {
      action: 'apply', id: ecoId, row_version: revRow.row_version,
    }));
    expect(unapprovedApply.status).toBe(409);
    expect((await unapprovedApply.json()).error.code).toBe('ECO_NOT_EFFECTIVE');
  });
});
