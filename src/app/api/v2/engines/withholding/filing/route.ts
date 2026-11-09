import { defineRoute } from '@/server/http/defineRoute';
import { hrRoute } from '@/server/hr/w4/schema';
import { filingQuery, readWithholding } from '@/server/hr/w4/sensitiveFiles';

export const GET = hrRoute(defineRoute({ method: 'GET', action: 'read', resourceType: 'withholding_filing',
  readOnly: true, requireMfa: true, schema: filingQuery, handler: ctx => readWithholding(ctx, 'filing') }));
