import { defineRoute } from '@/server/http/defineRoute';
import { rangeSchema } from '@/server/engines/attendance/schema';
import { runAttendance } from '@/server/engines/attendance/run';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'attendance_day',
  schema: rangeSchema,
  successStatus: 200,
  handler: runAttendance,
});
