import type { PoolClient } from 'pg';
import type { BootstrapBillingInput, BootstrapBillingOutput } from './types';
import { MODULE_IDS } from '@/lib/subscription/moduleCatalog';

export async function bootstrapCompanyBilling(
  client: PoolClient,
  params: BootstrapBillingInput
): Promise<BootstrapBillingOutput> {
  const { companyId, planVersionId, memberId } = params;

  // 1. 청구 계정 확보
  const billingRes = await client.query(
    `INSERT INTO app.billing_account (id, company_id, status)
     VALUES (app.uuidv7(), $1, 'ACTIVE')
     ON CONFLICT (company_id) DO UPDATE SET status = 'ACTIVE'
     RETURNING id`,
    [companyId]
  );
  const billingAccountId = billingRes.rows[0].id;

  // 2. 확정된 무료 플랜 버전 확인 (가짜 기본값·임의 가격 금지)
  let planRow: any = null;
  if (planVersionId) {
    const planRes = await client.query(
      `SELECT id, plan_code, price_krw, features
       FROM app.plan_version
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, planVersionId]
    );
    planRow = planRes.rows[0];
  } else {
    const freeRes = await client.query(
      `SELECT id, plan_code, price_krw, features
       FROM app.plan_version
       WHERE company_id = $1 AND plan_code = 'FREE' AND price_krw = 0 AND cancelled_at IS NULL
       ORDER BY version_no DESC LIMIT 1`,
      [companyId]
    );
    planRow = freeRes.rows[0];
  }

  if (!planRow) {
    return {
      billingAccountId,
      subscriptionId: null,
    };
  }

  // 3. 구독 생성
  const subRes = await client.query(
    `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status)
     VALUES (app.uuidv7(), $1, $2, $3, (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date, 'ACTIVE')
     RETURNING id`,
    [companyId, billingAccountId, planRow.id]
  );
  const subscriptionId = subRes.rows[0].id;

  // 4. 플랜 features에 명시된 기능 권리(entitlement) 등록
  const features = (planRow.features || {}) as Record<string, unknown>;
  for (const [code, val] of Object.entries(features)) {
    if ((MODULE_IDS as readonly string[]).includes(code)) continue; // 판매 모듈 entitlement 는 결제 확정(app.apply_module_purchase)만 쓴다
    if (code === 'maxStaff' || code === 'maxLists') {
      const limitVal = typeof val === 'number' ? val : null;
      await client.query(
        `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, limit_value, valid_from)
         VALUES (app.uuidv7(), $1, $2, $3, $4, clock_timestamp())`,
        [companyId, subscriptionId, code, limitVal]
      );
    } else if (val === true || val === 'ACTIVE') {
      await client.query(
        `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, valid_from)
         VALUES (app.uuidv7(), $1, $2, $3, clock_timestamp())`,
        [companyId, subscriptionId, code]
      );
    }
  }

  // 5. 초기 멤버가 제공된 경우 좌석 할당
  if (memberId) {
    await client.query(
      `INSERT INTO app.seat_assignment (id, company_id, subscription_id, member_id, assigned_at)
       VALUES (app.uuidv7(), $1, $2, $3, clock_timestamp())`,
      [companyId, subscriptionId, memberId]
    );
  }

  return {
    billingAccountId,
    subscriptionId,
  };
}
