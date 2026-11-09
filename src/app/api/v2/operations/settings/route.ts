import { defineRoute } from '@/server/http/defineRoute';
import {
  listCompanySettings,
  setCompanySetting,
} from '@/server/operations/w4/settings';
import { UpdateSettingSchema } from '@/server/operations/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'company_setting',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId } = ctx;
    const settings = await listCompanySettings(client, companyId);
    return { settings };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'company_setting',
  schema: UpdateSettingSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const updated = await setCompanySetting(
      client,
      companyId,
      input.setting_key,
      input.value,
      input.effective_from
    );
    return { setting: updated };
  },
});
