import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { createInvite } from '@/server/invites/service';

export const runtime = 'nodejs';

const inviteRowSchema = z
  .object({
    email: z
      .string()
      .trim()
      .max(254)
      .email()
      .transform((e) => e.toLowerCase()),
    name: z.string().trim().max(100).optional(),
    display_name: z.string().trim().max(100).optional(),
    org_unit_id: z.string().uuid().optional(),
    ttl_hours: z.number().int().min(1).max(168).optional(),
  })
  .strict();

const importInvitesSchema = z
  .object({
    mode: z.enum(['preview', 'commit']).default('preview'),
    rows: z.array(inviteRowSchema).min(1).max(400),
  })
  .strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'membership',
  schema: importInvitesSchema,
  successStatus: 200,
  handler: async ({ client, input }) => {
    const { mode, rows } = input;

    if (mode === 'preview') {
      const validRows: typeof rows = [];
      const invalidRows: Array<{ email: string; error: string }> = [];

      for (const row of rows) {
        if (row.org_unit_id) {
          const check = await client.query(
            'SELECT 1 FROM app.org_unit WHERE id = $1 AND company_id = app.current_company_id()',
            [row.org_unit_id]
          );
          if (check.rowCount === 0) {
            invalidRows.push({ email: row.email, error: 'INVALID_ORG_UNIT' });
            continue;
          }
        }
        validRows.push(row);
      }

      return {
        mode: 'preview',
        total: rows.length,
        valid: validRows.length,
        invalid: invalidRows.length,
        errors: invalidRows,
      };
    }

    const createdInvites = [];
    for (const row of rows) {
      const created = await createInvite(client, {
        email: row.email,
        org_unit_id: row.org_unit_id,
        ttl_hours: row.ttl_hours,
      });
      createdInvites.push(created);
    }

    return {
      mode: 'commit',
      total: rows.length,
      created_count: createdInvites.length,
      invites: createdInvites,
    };
  },
});
