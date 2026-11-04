import { NextResponse, type NextRequest } from 'next/server';
import { readIdempotencyKey } from '@/lib/finance/taxInvoice/issueFlow/idempotency';
import { modifyInvoice } from '@/lib/finance/taxInvoice/issueFlow/modifyService';
import { ModifyBodySchema, toModificationInput } from '@/lib/finance/taxInvoice/issueFlow/routeSchemas';
import { readJsonBody, taxFlowDeps, taxFlowResponse, taxRouteContext } from '@/lib/finance/taxInvoice/issueFlow/routeKit.server';

export const dynamic = 'force-dynamic';

/** 수정세금계산서 발행(6대 사유) — 원본은 발행 완료 + 승인번호 필요 */
export async function POST(req: NextRequest) {
  try {
    const ctx = await taxRouteContext(req, 'modify');
    if (!ctx.ok) return ctx.res;
    const key = readIdempotencyKey(req.headers);
    const body = ModifyBodySchema.parse(await readJsonBody(req));
    const input = toModificationInput(body.input);
    const prepared = await taxFlowDeps(ctx.db);
    if (!prepared.ok) return prepared.res;
    const result = await modifyInvoice(prepared.deps, ctx.actor, {
      invoiceId: body.invoice_id,
      key,
      reason: body.reason,
      input,
    });
    return NextResponse.json(result);
  } catch (caught: unknown) {
    return taxFlowResponse(caught, '수정세금계산서 발행 중 오류가 발생했습니다.');
  }
}
