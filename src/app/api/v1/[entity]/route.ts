import { after } from 'next/server';
import { getClientIp } from '@/lib/http/clientIp';
import { PUBLIC_API_ENTITIES, toApiObject, type PublicApiEntity } from '@/lib/publicApi/entityView';
import { apiErrorResponse } from '@/lib/publicApi/apiErrors';
import { verifyApiKey, scheduleApiKeyUsage } from '@/lib/publicApi/apiKeyAuth';
import { parseApiKey } from '@/lib/publicApi/apiKeyToken';
import { listEntity, decodeCursor, InvalidCursorError } from '@/lib/publicApi/entityQuery';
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
  context: { params: Promise<{ entity: string }> | { entity: string } }
): Promise<Response> {
  const { entity } = await context.params;

  // 1. 엔터티 확인
  if (!PUBLIC_API_ENTITIES.includes(entity as PublicApiEntity)) {
    return apiErrorResponse('NOT_FOUND');
  }

  // 2. 파라미터 검증
  const url = new URL(req.url, 'http://localhost');
  for (const key of url.searchParams.keys()) {
    if (key !== 'limit' && key !== 'cursor') return apiErrorResponse('UNKNOWN_PARAM');
  }

  const limitRaw = url.searchParams.get('limit');
  let limit = 50;
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) return apiErrorResponse('INVALID_PARAM');
    const parsed = parseInt(limitRaw, 10);
    if (parsed < 1 || parsed > 100) return apiErrorResponse('INVALID_PARAM');
    limit = parsed;
  }

  const cursorParam = url.searchParams.get('cursor');
  if (cursorParam !== null) {
    if (!/^[A-Za-z0-9_-]+$/.test(cursorParam)) return apiErrorResponse('INVALID_CURSOR');
    try {
      const dec = Buffer.from(cursorParam, 'base64url').toString('utf-8');
      if (Buffer.from(dec, 'utf-8').toString('base64url') !== cursorParam || dec.includes('..') || /\s/.test(dec)) {
        return apiErrorResponse('INVALID_CURSOR');
      }
    } catch {
      return apiErrorResponse('INVALID_CURSOR');
    }
  }

  // 3. API 키 검증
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

  // 4. 커서 정밀 검증
  if (cursorParam !== null && !decodeCursor(cursorParam, entity === 'items', ctx.company_code)) {
    return apiErrorResponse('INVALID_CURSOR');
  }

  // 5. 조회
  const db = await resolveDb();
  let queryRes;
  try {
    queryRes = await listEntity(db, ctx.company_code, entity as PublicApiEntity, { limit, cursor: cursorParam || undefined });
  } catch (err: unknown) {
    if (err instanceof InvalidCursorError) return apiErrorResponse('INVALID_CURSOR');
    return apiErrorResponse('INTERNAL_ERROR');
  }

  const { docs, scanned, nextCursor } = queryRes;
  const data = docs
    .map((doc) => toApiObject(entity as PublicApiEntity, doc.id, doc.data, doc.listId))
    .filter((v): v is Record<string, unknown> => v !== null);

  // 6. 사용량 & 스탬프
  const reads = Math.max(1, scanned);
  await scheduleApiKeyUsage(ctx, reads);
  queueUsageStamp(ctx.company_code, `apikey_${ctx.keyId}`, ctx.module, 'DOWNLOAD', pathname);

  // 7. 접속기록 (clients 전용)
  if (isAccessLoggedPath(pathname)) {
    const subjects = data.map((d) => String(d.id || '')).filter(Boolean).slice(0, 50);
    const event = buildApiEvent({
      method: 'GET', pathname, query: sanitizeQuery(url.searchParams),
      subjects, count: data.length, ip: ctx.ip, kind: 'API', gateResult: 'OK',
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
  headers.set('X-Reads-Remaining', String(Math.max(0, ctx.limits.public_api_daily_reads - reads)));

  return new Response(
    JSON.stringify({ object: 'list', data, has_more: nextCursor !== null, next_cursor: nextCursor }),
    { status: 200, headers }
  );
}
