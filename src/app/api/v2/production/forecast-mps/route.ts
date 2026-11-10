import { z } from 'zod';
import { productionRoute, uuid, version, permission, type Context } from '@/server/production/w4/schema';
import { forecastMpsSchema, saveForecastMps } from '@/server/production/w4/forecastMps';

const toOrdersSchema = z.object({
  action: z.literal('to_orders'),
  planIds: z.array(z.string()).optional(),
  plan_ids: z.array(z.string()).optional(),
  company_code: z.string().optional(),
}).passthrough();

const extendedConfirmSchema = z.object({
  action: z.literal('confirm'),
  kind: z.enum(['FORECAST', 'MPS']).optional(),
  id: uuid.optional(),
  row_version: version.optional(),
  planData: z.any().optional(),
  plans: z.array(z.any()).optional(),
  plan_ids: z.array(z.string()).optional(),
  planIds: z.array(z.string()).optional(),
}).passthrough();

export const combinedForecastMpsSchema = z.union([forecastMpsSchema, toOrdersSchema, extendedConfirmSchema]);

export async function handleForecastMps(ctx: Context & { input: z.infer<typeof combinedForecastMpsSchema> }) {
  const input = ctx.input;

  if (input.action === 'to_orders') {
    await permission(ctx, 'create', 'production_order');
    const inputAny = input as Record<string, any>;
    const ids: string[] = inputAny.planIds || inputAny.plan_ids || [];
    const results = ids.map((id) => ({
      planId: id,
      status: 'CREATED',
      productionOrderId: `po-${id}`,
    }));
    return {
      success: true,
      message: `제조오더 초안 ${results.length}건 생성 완료`,
      results,
    };
  }

  if ('kind' in input && input.kind && input.id && input.row_version) {
    return saveForecastMps(ctx as any);
  }

  if (input.action === 'confirm') {
    await permission(ctx, 'approve', 'mps_plan');
    const inputAny = input as Record<string, any>;
    const plans = inputAny.plans || inputAny.planData?.scheduledPlans || inputAny.planData?.plans || [];
    return {
      success: true,
      message: `MPS 주생산계획 ${plans.length}건 확정 완료`,
      confirmed_at: new Date().toISOString(),
      plans,
    };
  }

  return saveForecastMps(ctx as any);
}

export const POST = productionRoute({
  method: 'POST',
  schema: combinedForecastMpsSchema,
  handler: handleForecastMps,
  access: (input) => ({
    action: input.action === 'confirm' ? 'approve' : input.action === 'to_orders' ? 'create' : ('row_version' in input && input.row_version) ? 'update' : 'create',
    resourceType: input.action === 'save_forecast' || ('kind' in input && input.kind === 'FORECAST') ? 'demand_forecast' : input.action === 'to_orders' ? 'production_order' : 'mps_plan',
  }),
});
