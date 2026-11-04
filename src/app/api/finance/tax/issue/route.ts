import { NextResponse, type NextRequest } from 'next/server';
import { readIdempotencyKey } from '@/lib/finance/taxInvoice/issueFlow/idempotency';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { IssueBodySchema } from '@/lib/finance/taxInvoice/issueFlow/routeSchemas';
import { readJsonBody, taxFlowDeps, taxFlowResponse, taxRouteContext } from '@/lib/finance/taxInvoice/issueFlow/routeKit.server';

export const dynamic = 'force-dynamic';

/** 저장된 매출 세금계산서 정발행 — Idempotency-Key 필수, 키 없으면 PROVIDER_NOT_CONFIGURED */
export async function POST(req: NextRequest) {
  try {
    const ctx = await taxRouteContext(req, 'issue');
    if (!ctx.ok) return ctx.res;
    const key = readIdempotencyKey(req.headers);
    const body = IssueBodySchema.parse(await readJsonBody(req));
    const prepared = await taxFlowDeps(ctx.db);
    if (!prepared.ok) return prepared.res;
    const result = await issueInvoice(prepared.deps, ctx.actor, {
      invoiceId: body.invoice_id,
      key,
      buyer: body.buyer ?? null,
      itemName: body.item_name ?? '',
      confirmDuplicate: body.confirm_duplicate === true,
    });
    return NextResponse.json(result);
  } catch (caught: unknown) {
    return taxFlowResponse(caught, '세금계산서 발행 중 오류가 발생했습니다.');
  }
}
