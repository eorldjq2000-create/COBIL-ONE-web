import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute, shiftsSchema } from '@/server/hr/w4/schema';
import { saveShifts } from '@/server/hr/w4/shifts';

export const POST = hrRoute(defineRoute({
  method: 'POST', schema: shiftsSchema, handler: saveShifts, successStatus: 200,
}));
