import { after } from 'next/server';
import { getClientIp } from '@/lib/http/clientIp';
import { PUBLIC_API_ENTITIES, toApiObject, type PublicApiEntity } from '@/lib/publicApi/entityView';
import { apiErrorResponse } from '@/lib/publicApi/apiErrors';
import { verifyApiKey, scheduleApiKeyUsage } from '@/lib/publicApi/apiKeyAuth';
import { parseApiKey } from '@/lib/publicApi/apiKeyToken';
import { getEntity, isValidDocId } from '@/lib/publicApi/entityQuery';
import { isAccessLoggedPath } from '@/lib/audit/accessLogScope';
import { writeEvent } from '@/lib/audit/accessLog';
import { buildApiEvent, sanitizeQuery } from '@/lib/audit/accessLogEntry';
import { queueUsageStamp } from '@/lib/billing/usageStamp';
import type { AppUserData } from '@/lib/api-auth';

export const dynamic = 'force-dynamic';

async function resolveDb() {
  try { return (await import('@/lib/firebase-admin')).getAdminDb(); }
  catch { return (await import('@/lib/firebaseAdmin')).adminDb; }
}

async function handleScopeFailureAccessLog(req: Request, pathname: string, url: URL, entity: string) {
  if (entity !== 'clients' && !isAccessLoggedPath(pathname)) return;
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return;
  const keyId = parseApiKey(authHeader.slice(7));
  if (!keyId) return;

  try {
    const db = await resolveDb();
    const snap = await db.collection('PublicApiKeys').doc(keyId).get();
    if (!snap.exists) return;
    const data = (typeof snap.data === 'function' ? snap.data() : snap.data) || {};
    const cc = data.company_code;
    if (!cc) return;

    const event = buildApiEvent({
      method: 'GET', pathname, query: sanitizeQuery(url.searchParams),
      ip: getClientIp(req), gateResult: 'INSUFFICIENT_SCOPE', count: 0, kind: 'API',
    });
    const uData: AppUserData = { uid: `apikey_${keyId}`, company_code: cc, name: data.name || data.key_name || '', role: 'api_key' };
    const runWrite = () => writeEvent(cc, `apikey_${keyId}`, uData, event, req);
    try { after(runWrite); } catch { await runWrite(); }
  } catch { /* ignore audit error */ }
}

export async function GET(
  req: Request,
  context: { params: Promise<{ entity: string; id: string }> | { entity: string; id: string } }
): Promise<Response> {
  const { entity, id } = await context.params;

  // 1. 엔터티 확인
  if (!PUBLIC_API_ENTITIES.includes(entity as PublicApiEntity)) {
    return apiErrorResponse('NOT_FOUND');
  }

  // 2. 단건 식별자(ID) 검증
  if (!isValidDocId(id, entity === 'items')) {
    return apiErrorResponse('INVALID_ID');
  }

  // 3. 쿼리 파라미터 검증 (단건 조회는 파라미터 미지원)
  const url = new URL(req.url, 'http://localhost');
  if (Array.from(url.searchParams.keys()).length > 0) {
    return apiErrorResponse('UNKNOWN_PARAM');
  }

  // 4. API 키 검증
  const authRes = await verifyApiKey(req, entity);
  const pathname = url.pathname;
  if (!authRes.ok) {
    if (authRes.response.status === 403) {
      try {
        const clonedBody = await authRes.response.clone().json();
        if (clonedBody?.error?.code === 'INSUFFICIENT_SCOPE') {
          await handleScopeFailureAccessLog(req, pathname, url, entity);
        }
      } catch { /* ignore clone error */ }
    }
    return authRes.response;
  }

  const { ctx } = authRes;

  // 5. DB 조회
  const db = await resolveDb();
  let doc;
  try {
    doc = await getEntity(db, ctx.company_code, entity as PublicApiEntity, id);
  } catch {
    return apiErrorResponse('INTERNAL_ERROR');
  }

  if (!doc) {
    return apiErrorResponse('NOT_FOUND');
  }

  const apiObj = toApiObject(entity as PublicApiEntity, doc.id, doc.data, doc.listId);
  if (!apiObj) {
    return apiErrorResponse('NOT_FOUND');
  }

  // 6. 사용량 & 스탬프 (단건 조회: reads = 1)
  await scheduleApiKeyUsage(ctx, 1);
  queueUsageStamp(ctx.company_code, `apikey_${ctx.keyId}`, ctx.module, 'DOWNLOAD', pathname);

  // 7. 접속기록 (clients 전용)
  if (isAccessLoggedPath(pathname)) {
    const event = buildApiEvent({
      method: 'GET', pathname, query: sanitizeQuery(url.searchParams),
      subjects: [doc.id], count: 1, ip: ctx.ip, kind: 'API', gateResult: 'OK',
    });
    const uData: AppUserData = { uid: `apikey_${ctx.keyId}`, company_code: ctx.company_code, name: ctx.keyName, role: 'api_key' };
    const runWrite = () => writeEvent(ctx.company_code, `apikey_${ctx.keyId}`, uData, event, req);
    try { after(runWrite); } catch { await runWrite(); }
  }

  // 8. 응답 생성
  const headers = new Headers();
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('X-RateLimit-Limit', String(ctx.limits.public_api_daily_requests));
  headers.set('X-RateLimit-Remaining', String(Math.max(0, ctx.limits.public_api_daily_requests - ctx.usageToday - 1)));
  headers.set('X-Reads-Remaining', String(Math.max(0, ctx.limits.public_api_daily_reads - 1)));

  return new Response(JSON.stringify({ data: apiObj }), { status: 200, headers });
}
