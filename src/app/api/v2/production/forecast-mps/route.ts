import { defineRoute } from '@/server/http/defineRoute';
import { forecastMpsSchema, saveForecastMps } from '@/server/production/w4/forecastMps';

export const POST = defineRoute({
  method: 'POST', schema: forecastMpsSchema, handler: saveForecastMps,
});
