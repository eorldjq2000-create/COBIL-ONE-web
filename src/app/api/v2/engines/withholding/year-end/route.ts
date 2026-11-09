import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { readWithholding, yearEndQuery } from '@/server/hr/w4/sensitiveFiles';

export const GET = hrRoute(defineRoute({ method: 'GET', action: 'read', resourceType: 'year_end_settlement',
  readOnly: true, requireMfa: true, schema: yearEndQuery, handler: ctx => readWithholding(ctx, 'year-end') }));
