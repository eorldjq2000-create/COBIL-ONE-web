import { defineRoute } from '@/server/http/defineRoute';
import { readSchema } from '@/server/engines/openitem/schema';
import { readOpenitems } from '@/server/engines/openitem/report';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'open_item',
  readOnly: true,
  schema: readSchema,
  handler: ctx => readOpenitems(ctx, false),
});
