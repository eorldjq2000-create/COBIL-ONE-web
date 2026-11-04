import { NextResponse, type NextRequest } from 'next/server';
import { readIdempotencyKey } from '@/lib/finance/taxInvoice/issueFlow/idempotency';
import { cancelInvoice } from '@/lib/finance/taxInvoice/issueFlow/cancelService';
import { CancelBodySchema } from '@/lib/finance/taxInvoice/issueFlow/routeSchemas';
import { readJsonBody, taxFlowDeps, taxFlowResponse, taxRouteContext } from '@/lib/finance/taxInvoice/issueFlow/routeKit.server';

export const dynamic = 'force-dynamic';

/** 발행취소 — 국세청 전송 전만 가능 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await taxRouteContext(req, 'cancel');
    if (!ctx.ok) return ctx.res;
    const key = readIdempotencyKey(req.headers);
    const body = CancelBodySchema.parse(await readJsonBody(req));
    const prepared = await taxFlowDeps(ctx.db);
    if (!prepared.ok) return prepared.res;
    const result = await cancelInvoice(prepared.deps, ctx.actor, { invoiceId: body.invoice_id, key, memo: body.memo });
    return NextResponse.json(result);
  } catch (caught: unknown) {
    return taxFlowResponse(caught, '세금계산서 발행취소 중 오류가 발생했습니다.');
  }
}
