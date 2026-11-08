import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { GET as getOrders } from '../../src/app/api/v2/portal/orders/route';
import { GET as getOrderDetail } from '../../src/app/api/v2/portal/orders/[id]/route';
import { GET as getShipmentDetail } from '../../src/app/api/v2/portal/shipments/[id]/route';
import { GET as getInvoiceDetail } from '../../src/app/api/v2/portal/invoices/[id]/route';
import { GET as getLedger } from '../../src/app/api/v2/portal/ledger/route';
import { GET as downloadDoc } from '../../src/app/api/v2/portal/documents/[id]/download/route';

describe('W4 U-S 할 일 1번: 포털 권한 격리 및 타 거래처·회사 데이터 차단 (Scope Isolation)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let authUserIdA: string;
  let partyAId: string;
  let partyBId: string;
  let partyCId: string;
  let principalAId: string;
  let orderAId: string;
  let orderBId: string;
  let orderCId: string;
  let shipmentBId: string;
  let invoiceBId: string;
  let openItemAId: string;
  let openItemBId: string;
  let file2Id: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_scope');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    authUserIdA = crypto.randomUUID();
    tokenA = await createTestToken(authUserIdA);

    partyAId = env.seed.partyId;
    partyBId = crypto.randomUUID();
    partyCId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES
       ($1, $2, 'PT-B', '거래처B', '거래처B'),
       ($3, $4, 'PT-C', '거래처C', '거래처C')`,
      [partyBId, env.seed.companyAId, partyCId, env.seed.companyBId]
    );

    principalAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalAId, env.seed.companyAId, partyAId, authUserIdA]
    );

    orderAId = crypto.randomUUID();
    orderBId = crypto.randomUUID();
    orderCId = crypto.randomUUID();

    await client.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status) VALUES
       ($1, $2, 'SO-A-01', $3, '2026-11-09', 'APPROVED'),
       ($4, $2, 'SO-B-01', $5, '2026-11-09', 'APPROVED'),
       ($6, $7, 'SO-C-01', $8, '2026-11-09', 'APPROVED')`,
      [orderAId, env.seed.companyAId, partyAId, orderBId, partyBId, orderCId, env.seed.companyBId, partyCId]
    );

    shipmentBId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.shipment (id, company_id, document_no, sales_order_id, status)
       VALUES ($1, $2, 'SHP-B-01', $3, 'PLANNED')`,
      [shipmentBId, env.seed.companyAId, orderBId]
    );

    invoiceBId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.tax_invoice (id, company_id, document_no, supplier_party_id, customer_party_id, issue_date, status, supply_amount_krw, tax_amount_krw)
       VALUES ($1, $2, 'INV-B-01', $3, $4, '2026-11-09', 'DRAFT', 100000, 10000)`,
      [invoiceBId, env.seed.companyAId, partyBId, partyBId]
    );

    openItemAId = crypto.randomUUID();
    openItemBId = crypto.randomUUID();
    const lineAId = crypto.randomUUID();
    const lineBId = crypto.randomUUID();
    await client.query('ALTER TABLE app.open_item DISABLE TRIGGER ALL');
    await client.query(
      `INSERT INTO app.open_item (id, company_id, party_id, journal_line_id, account_id, ledger_side, original_amount_krw, status) VALUES
       ($1, $2, $3, $5, $7, 'AR', 100000, 'OPEN'),
       ($4, $2, $6, $8, $7, 'AR', 200000, 'OPEN')`,
      [openItemAId, env.seed.companyAId, partyAId, openItemBId, lineAId, partyBId, env.seed.arAccountId, lineBId]
    );
    await client.query('ALTER TABLE app.open_item ENABLE TRIGGER ALL');

    file2Id = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'default', 'secret.pdf', 'secret.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [file2Id, env.seed.companyBId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 주문 목록 조회 시 자사(거래처A) 주문만 조회되고 타 거래처(거래처B) 주문은 노출 0건이어야 한다', async () => {
    const res = await getOrders(
      makeReq({ method: 'GET', url: '/api/v2/portal/orders', token: tokenA })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    const ids = data.rows.map((r: any) => r.id);
    expect(ids).toContain(orderAId);
    expect(ids).not.toContain(orderBId);
    expect(ids).not.toContain(orderCId);
  });

  it('2. 동일 회사의 타 거래처(거래처B) 주문 단건 요청 시 404 차단되어야 한다', async () => {
    const res = await getOrderDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/orders/${orderBId}`, token: tokenA }),
      { params: Promise.resolve({ id: orderBId }) }
    );
    expect(res.status).toBe(404);
  });

  it('3. 타 회사(회사2) 주문 단건 요청 시 404 차단되어야 한다', async () => {
    const res = await getOrderDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/orders/${orderCId}`, token: tokenA }),
      { params: Promise.resolve({ id: orderCId }) }
    );
    expect(res.status).toBe(404);
  });

  it('4. 타 거래처(거래처B)의 출하 단건 요청 시 404 차단되어야 한다', async () => {
    const res = await getShipmentDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/shipments/${shipmentBId}`, token: tokenA }),
      { params: Promise.resolve({ id: shipmentBId }) }
    );
    expect(res.status).toBe(404);
  });

  it('5. 타 거래처(거래처B)의 세금계산서 단건 요청 시 404 차단되어야 한다', async () => {
    const res = await getInvoiceDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/invoices/${invoiceBId}`, token: tokenA }),
      { params: Promise.resolve({ id: invoiceBId }) }
    );
    expect(res.status).toBe(404);
  });

  it('6. 원장 목록 조회 시 타 거래처의 채권/채무 항목이 노출되지 않아야 한다', async () => {
    const res = await getLedger(
      makeReq({ method: 'GET', url: '/api/v2/portal/ledger', token: tokenA })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    const ids = data.rows.map((r: any) => r.id);
    expect(ids).toContain(openItemAId);
    expect(ids).not.toContain(openItemBId);
  });

  it('7. 문서 권한이 없는 파일 다운로드 요청 시 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${file2Id}/download`, token: tokenA }),
      { params: Promise.resolve({ id: file2Id }) }
    );
    expect(res.status).toBe(404);
  });

  it('8. 클라이언트가 위조된 x-company-id 헤더를 전달해도 권한 출처가 되지 않고 인증된 회사로 격리되어야 한다', async () => {
    const req = makeReq({
      method: 'GET',
      url: `/api/v2/portal/orders/${orderCId}`,
      token: tokenA,
      headers: { 'x-company-id': env.seed.companyBId },
    });
    const res = await getOrderDetail(req, { params: Promise.resolve({ id: orderCId }) });
    expect(res.status).toBe(404);
  });
});
