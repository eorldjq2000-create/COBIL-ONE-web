import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const POST = defineRoute({
  method: 'POST',
  action: 'confirm',
  resourceType: 'sales_order',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const orderId = params.id;

    const orderRes = await client.query(
      `SELECT id, document_no, status FROM app.sales_order
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL
       FOR UPDATE`,
      [companyId, orderId]
    );

    if (orderRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '주문을 찾을 수 없습니다');
    }

    const order = orderRes.rows[0];
    if (order.status !== 'DRAFT') {
      throw new HttpError(409, 'CONFLICT', `확정할 수 없는 주문 상태입니다: ${order.status}`);
    }

    const updateRes = await client.query(
      `UPDATE app.sales_order
       SET status = 'APPROVED', updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2
       RETURNING id, document_no, status`,
      [orderId, companyId]
    );

    return {
      order: updateRes.rows[0],
    };
  },
});
