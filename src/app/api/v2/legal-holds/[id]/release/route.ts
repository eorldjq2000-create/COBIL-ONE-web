import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'legal_hold',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const holdId = params.id;

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('legal_hold:' || $1::text, 0))",
      [companyId]
    );

    const holdRes = await client.query(
      `SELECT id, status FROM app.legal_hold
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, holdId]
    );

    if (holdRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '법적보존을 찾을 수 없습니다');
    }

    const hold = holdRes.rows[0];
    if (hold.status === 'RELEASED') {
      throw new HttpError(409, 'CONFLICT', '이미 해제(RELEASED)된 법적보존입니다');
    }

    const updateRes = await client.query(
      `UPDATE app.legal_hold
       SET status = 'RELEASED', released_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2
       RETURNING *`,
      [holdId, companyId]
    );

    return {
      legal_hold: updateRes.rows[0],
    };
  },
});
