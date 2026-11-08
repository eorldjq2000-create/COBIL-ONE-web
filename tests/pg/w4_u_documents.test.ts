import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { getObjectStore } from '../../src/server/storage/objectStore';
import { GET as downloadDoc } from '../../src/app/api/v2/portal/documents/[id]/download/route';
import { GET as getOrderDetail } from '../../src/app/api/v2/portal/orders/[id]/route';

describe('W4 U-S: 포털 문서 다운로드 권한 및 민감 열 은닉 검증 (w4_u_documents)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let principalAId: string;
  let fileNormalId: string;
  let fileFutureId: string;
  let fileExpiredId: string;
  let fileCancelledId: string;
  let fileOtherPrincipalId: string;
  let fileCompanyBId: string;
  let filePendingId: string;
  let orderAId: string;

  beforeAll(async () => {
    env = await initTestDb('w4_u_docs');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const authUserId = crypto.randomUUID();
    tokenA = await createTestToken(authUserId);

    principalAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [principalAId, env.seed.companyAId, env.seed.partyId, authUserId]
    );

    const otherPrincipalId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.portal_principal (id, company_id, party_id, auth_user_id, status)
       VALUES ($1, $2, $3, $4, 'ACTIVE')`,
      [otherPrincipalId, env.seed.companyAId, env.seed.partyId, crypto.randomUUID()]
    );

    const store = getObjectStore();
    const addFile = async (fId: string, name: string, st: string, pId: string | null, pub: string, exp?: string, can?: boolean, cId = env.seed.companyAId) => {
      if (st === 'AVAILABLE') await store.put(name, Buffer.from(name === 'normal.pdf' ? 'Normal File Content' : `${name} Content`, 'utf-8'), 'application/pdf');
      await client.query(
        `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
         VALUES ($1, $2, 'default', $3, $3, 'application/pdf', 100, $4)`,
        [fId, cId, name, st]
      );
      if (pId) {
        await client.query(
          `INSERT INTO app.portal_document_access (id, company_id, portal_principal_id, document_type, document_id, published_at, expires_at, cancelled_at, cancelled_by, cancel_reason)
           VALUES ($1, $2, $3, 'TAX_INVOICE', $4, ${pub}, ${exp || 'null'}, ${can ? 'clock_timestamp()' : 'null'}, ${can ? '$5' : 'null'}, ${can ? "'취소'" : 'null'})`,
          can ? [crypto.randomUUID(), cId, pId, fId, env.seed.userAId] : [crypto.randomUUID(), cId, pId, fId]
        );
      }
    };

    // 1~7: 정상 / 미래 / 만료 / 취소 / 타인 / 타회사 / 미준비
    fileNormalId = crypto.randomUUID();
    await addFile(fileNormalId, 'normal.pdf', 'AVAILABLE', principalAId, "clock_timestamp() - interval '1 hour'");

    fileFutureId = crypto.randomUUID();
    await addFile(fileFutureId, 'future.pdf', 'AVAILABLE', principalAId, "clock_timestamp() + interval '1 day'");

    fileExpiredId = crypto.randomUUID();
    await addFile(fileExpiredId, 'expired.pdf', 'AVAILABLE', principalAId, "clock_timestamp() - interval '2 days'", "clock_timestamp() - interval '1 day'");

    fileCancelledId = crypto.randomUUID();
    await addFile(fileCancelledId, 'cancelled.pdf', 'AVAILABLE', principalAId, "clock_timestamp() - interval '1 hour'", undefined, true);

    fileOtherPrincipalId = crypto.randomUUID();
    await addFile(fileOtherPrincipalId, 'other.pdf', 'AVAILABLE', otherPrincipalId, "clock_timestamp() - interval '1 hour'");

    fileCompanyBId = crypto.randomUUID();
    await addFile(fileCompanyBId, 'compb.pdf', 'AVAILABLE', null, "clock_timestamp()", undefined, false, env.seed.companyBId);

    filePendingId = crypto.randomUUID();
    await addFile(filePendingId, 'pending.pdf', 'PENDING_UPLOAD', principalAId, "clock_timestamp() - interval '1 hour'");

    orderAId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, 'SO-TEST-DTO', $3, '2026-11-09', 'APPROVED')`,
      [orderAId, env.seed.companyAId, env.seed.partyId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 정상 공개된 문서는 바이너리 스트림 다운로드(200)가 정상 동작해야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileNormalId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileNormalId }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    const text = await res.text();
    expect(text).toBe('Normal File Content');
  });

  it('2. 미래 공개일(미공개) 문서는 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileFutureId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileFutureId }) }
    );
    expect(res.status).toBe(404);
  });

  it('3. 공개 만료된 문서는 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileExpiredId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileExpiredId }) }
    );
    expect(res.status).toBe(404);
  });

  it('4. 취소(cancelled_at)된 문서는 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileCancelledId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileCancelledId }) }
    );
    expect(res.status).toBe(404);
  });

  it('5. 타 principal에게만 부여된 문서는 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileOtherPrincipalId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileOtherPrincipalId }) }
    );
    expect(res.status).toBe(404);
  });

  it('6. 타 회사(회사B)의 파일 ID를 직접 주입해도 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${fileCompanyBId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: fileCompanyBId }) }
    );
    expect(res.status).toBe(404);
  });

  it('7. AVAILABLE 상태가 아닌 파일은 404 차단되어야 한다', async () => {
    const res = await downloadDoc(
      makeReq({ method: 'GET', url: `/api/v2/portal/documents/${filePendingId}/download`, token: tokenA }),
      { params: Promise.resolve({ id: filePendingId }) }
    );
    expect(res.status).toBe(404);
  });

  it('8. 포털 응답 DTO에 내부 원가·마진·작성자 ID·계좌 등 내부 열이 노출되지 않아야 한다', async () => {
    const res = await getOrderDetail(
      makeReq({ method: 'GET', url: `/api/v2/portal/orders/${orderAId}`, token: tokenA }),
      { params: Promise.resolve({ id: orderAId }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('cost_krw');
    expect(body).not.toHaveProperty('margin');
    expect(body).not.toHaveProperty('created_by');
    expect(body).not.toHaveProperty('updated_by');
    expect(body).not.toHaveProperty('bank_account');
  });
});
