import { z } from 'zod';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { withReadRequest } from '@/server/db/withReadRequest';
import { formatErrorResponse, httpErrorResponse } from '@/server/http/errors';
import { acquireEditLock, heartbeatEditLock, releaseEditLock } from '@/server/local/editLockStore';

export const runtime = 'nodejs';

const payloadSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('acquire'),
    resourceKey: z.string().trim().min(1).max(200),
    tabId: z.string().trim().min(4).max(64),
    force: z.boolean().optional(),
  }).strict(),
  z.object({
    action: z.literal('heartbeat'),
    resourceKey: z.string().trim().min(1).max(200),
    tabId: z.string().trim().min(4).max(64),
  }).strict(),
  z.object({
    action: z.literal('release'),
    resourceKey: z.string().trim().min(1).max(200),
    tabId: z.string().trim().min(4).max(64),
  }).strict(),
]);

export async function POST(req: Request): Promise<Response> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
  }

  let authUser;
  try {
    authUser = await verifyAccessToken(authHeader.slice(7).trim());
  } catch {
    return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다');
  }

  const companyId = req.headers.get('x-company-id')?.trim() ?? '';
  if (!z.string().uuid().safeParse(companyId).success) {
    return formatErrorResponse(400, 'BAD_REQUEST', '유효한 회사 식별자(x-company-id)가 필요합니다');
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 요청이 아닙니다');
  }

  const parsed = payloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '편집 잠금 요청 형식이 올바르지 않습니다');
  }

  try {
    const member = await withReadRequest({ user_id: authUser.id, companyId, branchId: null }, async (client) => {
      const res = await client.query<{ id: string; display_name: string }>(
        `SELECT id, display_name FROM app.member
         WHERE company_id = $1 AND (id = $2 OR auth_user_id = $2)
           AND status = 'ACTIVE' AND cancelled_at IS NULL
         LIMIT 1`,
        [companyId, authUser.id],
      );
      return res.rows[0] ?? null;
    });

    if (!member) {
      return formatErrorResponse(403, 'FORBIDDEN', '활성 회사 소속을 확인할 수 없습니다');
    }

    const input = parsed.data;
    if (input.action === 'acquire') {
      const result = acquireEditLock({
        companyId,
        resourceKey: input.resourceKey,
        memberId: member.id,
        user_id: authUser.id,
        userName: member.display_name || authUser.email || '사용자',
        tabId: input.tabId,
        force: input.force,
      });
      return Response.json({ ok: true, ...result });
    }

    if (input.action === 'heartbeat') {
      const result = heartbeatEditLock({
        companyId,
        resourceKey: input.resourceKey,
        memberId: member.id,
        tabId: input.tabId,
      });
      return Response.json({ ok: true, ...result });
    }

    const released = releaseEditLock({
      companyId,
      resourceKey: input.resourceKey,
      memberId: member.id,
      tabId: input.tabId,
    });
    return Response.json({ ok: true, released });
  } catch (err: any) {
    if (err?.code === '42501') {
      return formatErrorResponse(403, 'FORBIDDEN', '활성 회사 소속이 없습니다');
    }
    return httpErrorResponse(err);
  }
}
