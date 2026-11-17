import type { PoolClient } from 'pg';
import { checkRateLimit } from '@/lib/rateLimit';
import { HttpError } from '@/server/http/errors';

export const COUPON_RATE_LIMIT = 10;
export const COUPON_RATE_WINDOW_SEC = 60;

export async function assertCouponRateLimit(ctx: {
  client?: PoolClient;
  authUser: { id: string };
  input: { couponCode?: string };
}): Promise<void> {
  if (ctx.input?.couponCode === undefined) return;
  if (ctx.client) {
    const res = await ctx.client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS v");
    if (res.rows[0]?.v !== true) {
      return;
    }
  }
  const r = await checkRateLimit(
    `v2_coupon_limit_${ctx.authUser.id}`,
    COUPON_RATE_LIMIT,
    COUPON_RATE_WINDOW_SEC
  );
  if (!r.success) {
    throw new HttpError(429, 'TOO_MANY_REQUESTS', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  }
}
