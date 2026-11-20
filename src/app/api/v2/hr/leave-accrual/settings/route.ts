import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { leaveSettingsInput, readLeaveSettingsView, saveLeaveSettings } from '@/server/hr/leave/saveSettings';

export const GET = hrRoute(defineRoute({
  method: 'GET', readOnly: true, action: 'read', resourceType: 'company_setting', successStatus: 200, schema: z.object({}).strict(),
  handler: (ctx) => readLeaveSettingsView(ctx.client, ctx.companyId),
}));

export const PUT = hrRoute(defineRoute({
  method: 'PUT', action: 'manage', resourceType: 'company_setting', schema: leaveSettingsInput, successStatus: 200,
  handler: (ctx) => saveLeaveSettings(ctx.client, ctx.companyId, ctx.memberId, ctx.input),
}));
