import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { EXCLUDED_SALES_ORDER_STATUSES } from '@/server/analytics/status';

export interface GroundedContextResult {
  tool: string;
  data: unknown;
}

export async function queryGroundedContext(
  client: PoolClient,
  companyId: string,
  branchId: string | null | undefined,
  toolName: string,
  params?: Record<string, unknown>
): Promise<GroundedContextResult> {
  switch (toolName) {
    case 'sales_summary': {
      const days = typeof params?.days === 'number' ? params.days : 30;
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const res = await client.query(
        `SELECT
           count(*)::int AS count,
           coalesce(sum(total_amount_krw), 0)::text AS total_amount
         FROM app.sales_order
         WHERE company_id = $1
           AND ($2::uuid IS NULL OR branch_id = $2::uuid)
           AND cancelled_at IS NULL
           AND NOT (status = ANY($3::text[]))
           AND created_at >= $4`,
        [companyId, branchId ?? null, EXCLUDED_SALES_ORDER_STATUSES, since]
      );
      return { tool: toolName, data: res.rows[0] };
    }
    case 'production_status': {
      const res = await client.query(
        `SELECT
           status,
           count(*)::int AS count
         FROM app.production_order
         WHERE company_id = $1
           AND ($2::uuid IS NULL OR branch_id = $2::uuid)
           AND cancelled_at IS NULL
         GROUP BY status`,
        [companyId, branchId ?? null]
      );
      return { tool: toolName, data: res.rows };
    }
    case 'item_inventory': {
      const limit = Math.min(typeof params?.limit === 'number' ? params.limit : 50, 100);
      const res = await client.query(
        `SELECT
           id, sku, name, status
         FROM app.item
         WHERE company_id = $1
           AND cancelled_at IS NULL
         ORDER BY created_at DESC
         LIMIT $2`,
        [companyId, limit]
      );
      return { tool: toolName, data: res.rows };
    }
    default:
      throw new HttpError(
        400,
        'UNSUPPORTED_AI_TOOL',
        `고정 도구 외의 임의 명령 또는 알 수 없는 도구는 실행할 수 없습니다: ${toolName}`
      );
  }
}
