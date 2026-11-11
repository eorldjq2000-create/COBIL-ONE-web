import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { getPortOneBillingKey, deletePortOneBillingKey } from '../portone/client';
import {
  assertBillingKeyEncryptionConfigured,
  encryptBillingKey,
  decryptBillingKey,
} from './billingKeyCrypto';

export type RegisterBillingKeyInput = {
  billingKey: string;
};

export type RegisterBillingKeyResult = {
  billingKeyId: string;
  autoRenew: boolean;
};

export type RevokeBillingKeyResult = {
  revoked: boolean;
};

export async function registerBillingKey(
  client: PoolClient,
  ctx: { companyId: string; memberId: string },
  input: RegisterBillingKeyInput
): Promise<RegisterBillingKeyResult> {
  assertBillingKeyEncryptionConfigured();

  const existingActive = await client.query(
    "SELECT 1 FROM app.billing_key WHERE company_id = $1 AND status = 'ACTIVE' LIMIT 1",
    [ctx.companyId]
  );
  if (existingActive.rows.length > 0) {
    throw new HttpError(409, 'BILLING_KEY_EXISTS', '이미 활성화된 빌링키가 있습니다');
  }

  const keyInfo = await getPortOneBillingKey(input.billingKey);
  const expectedStoreId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
  const expectedCustomerId = `cmp_${ctx.companyId}`;

  if (
    keyInfo.status !== 'ISSUED' ||
    keyInfo.storeId !== expectedStoreId ||
    keyInfo.customerId !== expectedCustomerId
  ) {
    throw new HttpError(400, 'BILLING_KEY_INVALID', '유효하지 않은 빌링키입니다');
  }

  const subRes = await client.query(
    `SELECT id FROM app.subscription
     WHERE company_id = $1 AND cancelled_at IS NULL
     ORDER BY starts_on DESC, created_at DESC, id DESC
     LIMIT 1`,
    [ctx.companyId]
  );
  if (subRes.rows.length === 0) {
    throw new HttpError(409, 'SUBSCRIPTION_REQUIRED', '활성 구독이 필요합니다');
  }
  const subscriptionId = subRes.rows[0].id;

  const encrypted = encryptBillingKey(ctx.companyId, input.billingKey);
  let billingKeyId: string;
  try {
    const insertRes = await client.query(
      `INSERT INTO app.billing_key (
         company_id, created_by, billing_key_enc, status
       ) VALUES ($1, $2, $3, 'ACTIVE')
       RETURNING id`,
      [ctx.companyId, ctx.memberId, encrypted]
    );
    billingKeyId = insertRes.rows[0].id;
  } catch (err: any) {
    if (err?.code === '23505') {
      throw new HttpError(409, 'BILLING_KEY_EXISTS', '이미 활성화된 빌링키가 있습니다');
    }
    throw err;
  }

  await client.query(
    `UPDATE app.subscription
     SET auto_renew = true, renewal_attempts = 0, next_attempt_at = NULL, updated_at = clock_timestamp()
     WHERE id = $1 AND company_id = $2`,
    [subscriptionId, ctx.companyId]
  );

  await client.query(
    `INSERT INTO app.subscription_renewal_route (
       subscription_id, target_company_id, actor_member_id
     ) VALUES ($1, $2, $3)
     ON CONFLICT (subscription_id) DO UPDATE
     SET actor_member_id = EXCLUDED.actor_member_id,
         target_company_id = EXCLUDED.target_company_id`,
    [subscriptionId, ctx.companyId, ctx.memberId]
  );

  return { billingKeyId, autoRenew: true };
}

export async function revokeBillingKey(
  client: PoolClient,
  ctx: { companyId: string; memberId: string }
): Promise<RevokeBillingKeyResult> {
  const keyRes = await client.query(
    `SELECT id, billing_key_enc FROM app.billing_key
     WHERE company_id = $1 AND status = 'ACTIVE'
     FOR UPDATE`,
    [ctx.companyId]
  );
  if (keyRes.rows.length === 0) {
    throw new HttpError(404, 'BILLING_KEY_NOT_FOUND', '해지할 빌링키를 찾을 수 없습니다');
  }
  const keyRow = keyRes.rows[0];
  const billingKeyId = keyRow.id;

  await client.query(
    `UPDATE app.billing_key
     SET status = 'REVOKED', revoked_at = clock_timestamp(),
         updated_at = clock_timestamp(), updated_by = $2
     WHERE id = $1`,
    [billingKeyId, ctx.memberId]
  );

  await client.query(
    `UPDATE app.subscription
     SET auto_renew = false, updated_at = clock_timestamp()
     WHERE company_id = $1`,
    [ctx.companyId]
  );

  try {
    const plain = decryptBillingKey(ctx.companyId, keyRow.billing_key_enc);
    await deletePortOneBillingKey(plain);
  } catch {
    await client.query(
      `INSERT INTO app.outbox_event (
         id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
       ) VALUES (
         app.uuidv7(), $1::uuid, 'billing_key_delete_failed', 'billing_key', $2::uuid, $3,
         json_build_object('billingKeyId', $2::text)
       ) ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING`,
      [ctx.companyId, billingKeyId, `billing_key_delete_failed:${billingKeyId}`]
    );
  }

  return { revoked: true };
}
