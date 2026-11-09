import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_order',
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '수주 ID가 누락되었습니다');

    const orderRes = await ctx.client.query(
      `SELECT * FROM app.sales_order WHERE id = $1 AND company_id = $2`,
      [id, ctx.companyId]
    );
    if (orderRes.rowCount === 0) {
      throw new HttpError(404, 'NOT_FOUND', '수주를 찾을 수 없습니다');
    }

    const linesRes = await ctx.client.query(
      `SELECT * FROM app.sales_order_line WHERE sales_order_id = $1 AND company_id = $2 ORDER BY line_no ASC`,
      [id, ctx.companyId]
    );

    return {
      order: {
        ...orderRes.rows[0],
        lines: linesRes.rows,
      },
    };
  },
});

export const DELETE = defineRoute({
  method: 'DELETE',
  action: 'cancel',
  resourceType: 'sales_order',
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '수주 ID가 누락되었습니다');

    const orderRes = await ctx.client.query(
      `SELECT status FROM app.sales_order WHERE id = $1 AND company_id = $2 FOR UPDATE`,
      [id, ctx.companyId]
    );
    if (orderRes.rowCount === 0) {
      throw new HttpError(404, 'NOT_FOUND', '수주를 찾을 수 없습니다');
    }
    if (orderRes.rows[0].status !== 'DRAFT') {
      throw new HttpError(400, 'INVALID_STATUS', 'DRAFT 상태의 수주만 취소할 수 있습니다');
    }

    const res = await ctx.client.query(
      `UPDATE app.sales_order SET status = 'CANCELLED', updated_at = clock_timestamp() WHERE id = $1 AND company_id = $2 RETURNING id, status`,
      [id, ctx.companyId]
    );
    return { order: res.rows[0] };
  },
});
