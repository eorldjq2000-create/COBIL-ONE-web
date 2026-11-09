import { productionRoute } from '@/server/production/w4/schema';
import { forecastMpsSchema, saveForecastMps } from '@/server/production/w4/forecastMps';

export const POST = productionRoute({
  method: 'POST', schema: forecastMpsSchema, handler: saveForecastMps,
  access: (input) => ({
    action: input.action === 'confirm' ? 'approve' : input.row_version ? 'update' : 'create',
    resourceType: input.action === 'save_forecast' || ('kind' in input && input.kind === 'FORECAST') ? 'demand_forecast' : 'mps_plan',
  }),
});
