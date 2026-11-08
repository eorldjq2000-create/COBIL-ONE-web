import { defineRoute } from '@/server/http/defineRoute';
import { createDefinition, listForms } from '@/server/engines/approval/definition';
import { DefinitionSchema, EmptyQuery } from '@/server/engines/approval/schema';

export const GET = defineRoute({ method: 'GET', readOnly: true, schema: EmptyQuery, handler: listForms });
export const POST = defineRoute({
  method: 'POST', schema: DefinitionSchema, successStatus: 201, handler: createDefinition,
});
