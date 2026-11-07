import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { runDepreciation } from '@/server/engines/depreciation/runDepreciation';

const RunSchema = z.object({
  fixed_asset_id: z.string().uuid(),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'depreciation_schedule',
  schema: RunSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    return await runDepreciation(client, companyId, {
      fixed_asset_id: input.fixed_asset_id,
    });
  },
});
