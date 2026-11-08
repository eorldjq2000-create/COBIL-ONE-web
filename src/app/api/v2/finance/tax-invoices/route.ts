import { financeRoute } from '@/server/finance/w4/schema';
import { taxInvoiceReadSchema, taxInvoiceSchema, manageInvoice, readInvoice } from '@/server/finance/w4/taxInvoice';

export const GET = financeRoute({ method: 'GET', schema: taxInvoiceReadSchema,
  handler: ctx => readInvoice(ctx, ctx.input.invoice_id) });
export const POST = financeRoute({ method: 'POST', schema: taxInvoiceSchema,
  handler: ctx => manageInvoice(ctx, ctx.input) });
