// 서버 전용 — 발행 흐름 라우트 공통(인증·재무 쓰기 권한·속도 제한·공급자 열기·오류 응답)
import { NextResponse, type NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { ZodError } from 'zod';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkWritePermission } from '@/utils/permissions';
import { checkRateLimit } from '@/lib/rateLimit';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { toKstDateString } from '@/lib/kst';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { apiError } from '@/lib/apiErrorResponse';
import { TaxFlowError, taxFlowBody, taxFlowStatus } from './errors';
import { openTaxProvider } from './providerGate.server';
import type { FlowActor, FlowDeps, TaxDb } from './types';

export const TAX_FLOW_RATE_LIMIT = 10;
export const TAX_FLOW_RATE_WINDOW_SEC = 60;

type Ctx = { ok: true; actor: FlowActor; db: TaxDb } | { ok: false; res: NextResponse };

export async function taxRouteContext(req: NextRequest, action: string): Promise<Ctx> {
  const auth = await verifyUser(req);
  if (auth.status !== 200 || !auth.uid || !auth.userData?.company_code) {
    return { ok: false, res: NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status !== 200 ? auth.status : 401 }) };
  }
  const { uid, userData } = auth;
  const cc = userData.company_code;
  const db = getAdminDb();
  const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
  const canWrite = isMasterOrAdmin || (await checkWritePermission(uid, cc, 'canWriteFinance', db));
  if (!canWrite) return { ok: false, res: NextResponse.json(taxFlowBody('FORBIDDEN'), { status: 403 }) };

  const rl = await checkRateLimit(`tax-flow:${action}:${uid}`, TAX_FLOW_RATE_LIMIT, TAX_FLOW_RATE_WINDOW_SEC);
  if (!rl.success) return { ok: false, res: NextResponse.json(taxFlowBody('RATE_LIMITED'), { status: 429 }) };

  const branchSwitch = await readBranchSwitch(db, cc);
  return { ok: true, db, actor: { uid, cc, userData: userData as Record<string, unknown>, branchSwitch } };
}

async function loadHolidays(years: number[]): Promise<string[]> {
  const out: string[] = [];
  for (const y of years) {
    const r = await fetchKoreanHolidays(y);
    if (r.success) for (const h of r.holidays) if (h.isHoliday) out.push(h.date);
  }
  return out;
}

/** 키가 없으면 문서를 건드리기 전에 PROVIDER_NOT_CONFIGURED 로 끝낸다 */
export async function taxFlowDeps(db: TaxDb): Promise<{ ok: true; deps: FlowDeps } | { ok: false; res: NextResponse }> {
  const gate = await openTaxProvider(db);
  if (!gate.ok) {
    return { ok: false, res: NextResponse.json(taxFlowBody('PROVIDER_NOT_CONFIGURED', { reason: gate.reason }), { status: 503 }) };
  }
  return {
    ok: true,
    deps: {
      db,
      provider: gate.provider,
      mode: gate.mode,
      nowMs: () => Date.now(),
      todayKst: () => toKstDateString(),
      serverTimestamp: () => FieldValue.serverTimestamp(),
      loadHolidays,
    },
  };
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not object');
    return body as Record<string, unknown>;
  } catch {
    throw new TaxFlowError('INVALID_INPUT', { field: 'body' });
  }
}

export function taxFlowResponse(caught: unknown, fallback: string): NextResponse {
  if (caught instanceof TaxFlowError) {
    return NextResponse.json(taxFlowBody(caught.code, caught.detail), { status: taxFlowStatus(caught.code) });
  }
  if (caught instanceof ZodError) {
    const field = caught.issues[0]?.path.join('.') || null;
    return NextResponse.json(taxFlowBody('INVALID_INPUT', { field }), { status: 400 });
  }
  return apiError(caught, fallback);
}
