import { Client } from 'pg';
import crypto from 'node:crypto';
import { createTestToken } from './pgr3_0_fixture';

export const TEST_PLAN_VERSION_ID = '018f0000-0000-7000-8000-000000000001';
export const QUOTE_INPUT = {
  planVersionId: TEST_PLAN_VERSION_ID,
  seats: 1,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
};

export const TEST_ENV = {
  PORTONE_API_SECRET: 'test_secret',
  PORTONE_WEBHOOK_SECRET:
    'whsec_' + Buffer.from('test_whsec_key_32bytes_long_xxxxx').toString('base64'),
  NEXT_PUBLIC_PORTONE_STORE_ID: 'store-test',
};

export async function seedBillingForCompany(client: Client, companyId: string) {
  await client.query(
    `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
     VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system')
     ON CONFLICT (company_id, code, valid_from) DO NOTHING`,
    [crypto.randomUUID(), companyId]
  );
  await client.query(
    `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
     VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{"maxStaff":10}', '2026-01-01')
     ON CONFLICT (company_id, plan_code, version_no) DO NOTHING`,
    [TEST_PLAN_VERSION_ID, companyId]
  );
  const billingRes = await client.query(
    `INSERT INTO app.billing_account (id, company_id, status)
     VALUES (app.uuidv7(), $1, 'ACTIVE')
     ON CONFLICT (company_id) DO UPDATE SET status = 'ACTIVE'
     RETURNING id`,
    [companyId]
  );
  const subRes = await client.query(
    `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status)
     VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE')
     RETURNING id`,
    [companyId, billingRes.rows[0].id, TEST_PLAN_VERSION_ID]
  );
  return { planVersionId: TEST_PLAN_VERSION_ID, subscriptionId: subRes.rows[0].id };
}

export async function grantPayment(client: Client, companyId: string, memberId: string) {
  for (const act of ['create', 'update']) {
    await client.query(
      `INSERT INTO app.permission_grant (
         id, company_id, member_id, action, resource_type, scope_type, valid_from
       ) VALUES ($1, $2, $3, $4, 'payment', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), companyId, memberId, act]
    );
  }
}

export interface MockPaymentRecord {
  id: string;
  status: string;
  storeId: string | null;
  amount: { total: number };
  currency: string | null;
  paidAt: string | null;
}

export function portoneMock() {
  const payments = new Map<string, MockPaymentRecord>();
  const cancels: string[] = [];
  const lookups: string[] = [];
  let cancelStatus = 200;

  const mockSafeFetch = async (input: string | URL | Request, init?: any) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url;
    const method = (
      init?.method ||
      (typeof input === 'object' && 'method' in input ? (input as any).method : 'GET')
    ).toUpperCase();

    const cancelMatch = rawUrl.match(/\/payments\/([^/]+)\/cancel/);
    if (cancelMatch && method === 'POST') {
      const pid = decodeURIComponent(cancelMatch[1]);
      cancels.push(pid);
      if (cancelStatus !== 200) {
        return new Response(JSON.stringify({ message: 'Cancel failed' }), { status: cancelStatus });
      }
      return new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED' } }), {
        status: 200,
      });
    }

    const getMatch = rawUrl.match(/\/payments\/([^/]+)$/);
    if (getMatch && method === 'GET') {
      const pid = decodeURIComponent(getMatch[1]);
      lookups.push(pid);
      const found = payments.get(pid);
      if (!found) {
        return new Response(JSON.stringify({ message: 'Payment not found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          id: found.id,
          status: found.status,
          storeId: found.storeId,
          amount: found.amount,
          currency: found.currency,
          paidAt: found.paidAt,
        }),
        { status: 200 }
      );
    }
    return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
  };

  return {
    payments,
    cancels,
    lookups,
    get cancelStatus() {
      return cancelStatus;
    },
    set cancelStatus(v: number) {
      cancelStatus = v;
    },
    mockSafeFetch,
  };
}

export function signWebhook(
  secret: string,
  body: string,
  idOverride?: string,
  tsOverride?: string
) {
  const clean = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const key = Buffer.from(clean, 'base64');
  const id = idOverride || 'wh_' + crypto.randomUUID().replace(/-/g, '');
  const ts = tsOverride || Math.floor(Date.now() / 1000).toString();
  const toSign = `${id}.${ts}.${body}`;
  const sig = crypto.createHmac('sha256', key).update(toSign).digest('base64');
  return {
    'webhook-id': id,
    'webhook-timestamp': ts,
    'webhook-signature': `v1,${sig}`,
  };
}

export async function makeReq(
  url: string,
  body: unknown,
  user: string,
  companyId: string,
  idempotencyKey = crypto.randomUUID()
) {
  const token = await createTestToken(user);
  return new Request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      'x-company-id': companyId,
      'idempotency-key': idempotencyKey,
    },
    body: JSON.stringify(body),
  });
}
