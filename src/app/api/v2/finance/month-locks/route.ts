import { financeRoute } from '@/server/finance/w4/schema';
import {
  monthLockQuerySchema,
  monthLockWriteSchema,
  getMonthLock,
  setMonthLock,
} from '@/server/finance/w4/monthLock';

export const GET = financeRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'module_closing_lock',
  schema: monthLockQuerySchema,
  handler: ctx => getMonthLock(ctx.client, ctx.companyId, ctx.input.month),
});

export const POST = financeRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'module_closing_lock',
  schema: monthLockWriteSchema,
  requireMfa: true,
  successStatus: 200,
  handler: ctx => setMonthLock(ctx.client, ctx.companyId, ctx.memberId, ctx.input.month, ctx.input.locked, ctx.input.reason),
});
