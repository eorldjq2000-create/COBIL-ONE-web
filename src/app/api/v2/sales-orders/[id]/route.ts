import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_order',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const orderId = params.id;

    const orderRes = await client.query(
      `SELECT * FROM app.sales_order
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, orderId]
    );

    if (orderRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '주문을 찾을 수 없습니다');
    }

    const linesRes = await client.query(
      `SELECT * FROM app.sales_order_line
       WHERE company_id = $1 AND sales_order_id = $2 AND cancelled_at IS NULL
       ORDER BY line_no ASC`,
      [companyId, orderId]
    );

    return {
      order: {
        ...orderRes.rows[0],
        lines: linesRes.rows,
      },
    };
  },
});
