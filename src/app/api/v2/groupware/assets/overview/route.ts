import { defineRoute } from '@/server/http/defineRoute';
import { getAssetsOverview } from '@/server/groupware/w4/rental';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'rental_asset',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    return await getAssetsOverview(client, companyId);
  },
});
