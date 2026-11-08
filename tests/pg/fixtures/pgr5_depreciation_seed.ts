import type { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';

export interface InsertAssetParams {
  id?: string;
  companyId: string;
  branchId?: string | null;
  taxUnitId?: string | null;
  assetNo: string;
  name: string;
  acquiredOn: string;
  cost: bigint | number;
  lifeMonths: number;
  residual?: bigint | number;
  method?: 'STRAIGHT_LINE' | 'DECLINING_BALANCE';
  status?: 'DRAFT' | 'ACTIVE' | 'DISPOSED';
}

export async function insertFixedAsset(client: Client, p: InsertAssetParams): Promise<string> {
  const id = p.id || crypto.randomUUID();
  await client.query(
    `INSERT INTO app.fixed_asset (
      id, company_id, branch_id, tax_unit_id, asset_no, name,
      acquired_on, acquisition_cost_krw, useful_life_months,
      residual_value_krw, status, depreciation_method
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id,
      p.companyId,
      p.branchId || null,
      p.taxUnitId || null,
      p.assetNo,
      p.name,
      p.acquiredOn,
      p.cost.toString(),
      p.lifeMonths,
      (p.residual ?? 0).toString(),
      p.status || 'ACTIVE',
      p.method || 'STRAIGHT_LINE',
    ]
  );
  return id;
}

export async function insertAssetEvent(
  client: Client,
  companyId: string,
  assetId: string,
  type: string,
  date: string,
  amountKrw: bigint | number | null = null
): Promise<string> {
  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO app.asset_event (
      id, company_id, fixed_asset_id, event_type, event_date, amount_krw
    ) VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, companyId, assetId, type, date, amountKrw !== null ? amountKrw.toString() : null]
  );
  return id;
}

export async function lockAccountingMonth(
  client: Client,
  companyId: string,
  yearMonthDate: string
): Promise<void> {
  await client.query(
    `INSERT INTO app.module_closing_lock (
      id, company_id, module_type, lock_year_month, is_locked
    ) VALUES ($1, $2, 'ACCOUNTING', $3, true)
    ON CONFLICT (company_id, module_type, lock_year_month)
    DO UPDATE SET is_locked = true`,
    [crypto.randomUUID(), companyId, yearMonthDate]
  );
}

export async function signTestJwt(user_id: string, privateKey: jose.KeyLike): Promise<string> {
  return await new jose.SignJWT({ email: `${user_id}@example.com`, aal: 'aal2' })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(user_id)
    .setAudience('authenticated')
    .setIssuer('supabase-test')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
}

export function makePostReq(
  url: string,
  body: unknown,
  token: string,
  companyId: string,
  idemKey = `idem-${crypto.randomUUID()}`
): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'x-company-id': companyId,
      'idempotency-key': idemKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export function makeGetReq(url: string, token: string, companyId: string): Request {
  return new Request(url, {
    method: 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      'x-company-id': companyId,
    },
  });
}
