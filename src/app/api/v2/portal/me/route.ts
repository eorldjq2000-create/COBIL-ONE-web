import { z } from 'zod';
import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPrincipalProfile } from '@/server/portal/w4/principals';
import { HttpError } from '@/server/http/errors';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session }) => {
    return await getPrincipalProfile(client, session);
  },
});

export const PATCH = definePortalRoute({
  method: 'PATCH',
  schema: z.object({
    name: z.string().trim().min(1).max(100),
  }).strict(),
  handler: async ({ client, session, input }) => {
    const result = await client.query(
      `UPDATE app.portal_principal
       SET display_name = $1,
           row_version = row_version + 1,
           updated_at = clock_timestamp()
       WHERE id = $2 AND company_id = $3
       RETURNING display_name`,
      [input.name, session.principalId, session.companyId]
    );

    if (result.rowCount === 0) {
      throw new HttpError(404, 'NOT_FOUND', '포털 사용자를 찾을 수 없습니다');
    }

    return {
      ok: true,
      name: result.rows[0].display_name,
    };
  },
});
