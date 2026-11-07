import { defineRoute } from '@/server/http/defineRoute';
import { readRun } from '@/server/engines/mrp/read';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'mrp_run',
  readOnly: true,
  handler: readRun,
});
