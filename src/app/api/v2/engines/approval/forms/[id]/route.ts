import { defineRoute } from '@/server/http/defineRoute';
import { getForm } from '@/server/engines/approval/definition';
import { EmptyQuery } from '@/server/engines/approval/schema';

export const GET = defineRoute({ method: 'GET', readOnly: true, schema: EmptyQuery, handler: getForm });
