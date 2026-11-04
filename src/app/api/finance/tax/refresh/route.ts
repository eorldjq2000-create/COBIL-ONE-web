import { NextResponse, type NextRequest } from 'next/server';
import { refreshInvoice } from '@/lib/finance/taxInvoice/issueFlow/refreshService';
import { RefreshBodySchema } from '@/lib/finance/taxInvoice/issueFlow/routeSchemas';
import { readJsonBody, taxFlowDeps, taxFlowResponse, taxRouteContext } from '@/lib/finance/taxInvoice/issueFlow/routeKit.server';

export const dynamic = 'force-dynamic';

/** 상태 새로고침 — 공급자 조회 결과를 단조 전이로만 반영(멱등키 불필요) */
export async function POST(req: NextRequest) {
  try {
    const ctx = await taxRouteContext(req, 'refresh');
    if (!ctx.ok) return ctx.res;
    const body = RefreshBodySchema.parse(await readJsonBody(req));
    const prepared = await taxFlowDeps(ctx.db);
    if (!prepared.ok) return prepared.res;
    const result = await refreshInvoice(prepared.deps, ctx.actor, ctx.actor.cc, body.invoice_id);
    return NextResponse.json(result);
  } catch (caught: unknown) {
    return taxFlowResponse(caught, '세금계산서 상태 조회 중 오류가 발생했습니다.');
  }
}
