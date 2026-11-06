import { defineRoute } from '@/server/http/defineRoute';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'journal_entry',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const sourceId = input.source_id;

    let query = `SELECT * FROM app.journal_entry WHERE company_id = $1 AND cancelled_at IS NULL`;
    const params: any[] = [companyId];

    if (sourceId) {
      params.push(sourceId);
      query += ` AND source_id = $2`;
    }
    query += ` ORDER BY created_at DESC`;

    const entriesRes = await client.query(query, params);
    const items = [];

    for (const entry of entriesRes.rows) {
      const linesRes = await client.query(
        `SELECT jl.*, a.code AS account_code, a.name AS account_name
         FROM app.journal_line jl
         JOIN app.account a ON a.id = jl.account_id
         WHERE jl.company_id = $1 AND jl.journal_entry_id = $2 AND jl.cancelled_at IS NULL
         ORDER BY jl.line_no ASC`,
        [companyId, entry.id]
      );
      items.push({
        ...entry,
        lines: linesRes.rows,
      });
    }

    return {
      items,
    };
  },
});
