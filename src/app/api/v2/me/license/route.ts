import type { PoolClient } from 'pg';
import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import {
  activateLicenseCode,
  getLicenseStatus,
  LicenseClientError,
  transferLicenseSeat,
} from '@/server/local/licenseClient';
import { computeDeviceFingerprint, readLicenseTicket } from '@/server/local/licenseSession';

export const runtime = 'nodejs';

// companyHint·deviceFingerprint 는 옛 화면 호환으로 받기만 한다 — 회사 이름·기기 지문은 서버가 정한다(위조 방지).
const postLicenseSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('ACTIVATE'),
    code: z.string().min(4).max(64),
    deviceFingerprint: z.string().min(1).max(256).optional(),
    companyHint: z.string().min(1).max(128).optional(),
  }),
  z.object({
    action: z.literal('TRANSFER_SEAT'),
    fromUserId: z.string().min(1).max(128),
    toUserId: z.string().min(1).max(128),
    reason: z.string().min(1).max(500),
    companyHint: z.string().min(1).max(128).optional(),
  }),
]);

// 온보딩도 같은 값(company_name = legal_name)을 Worker 에 넘긴다 — 좌석 이관 권한이 이 값을 대조한다.
async function readCompanyLegalName(client: PoolClient, companyId: string): Promise<string> {
  const res = await client.query<{ legal_name: string | null }>('SELECT legal_name FROM app.company WHERE id = $1', [companyId]);
  const name = res.rows[0]?.legal_name?.trim();
  if (!name) throw new HttpError(404, 'COMPANY_NOT_FOUND', '회사 정보를 찾을 수 없습니다');
  return name;
}

async function assertOwnerOrAdmin(
  client: PoolClient,
  companyId: string,
  memberId: string,
): Promise<void> {
  const res = await client.query<{ is_admin: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM app.permission_grant p
       LEFT JOIN app.role_grade g ON g.id = p.role_grade_id AND g.company_id = p.company_id AND g.cancelled_at IS NULL
       WHERE p.company_id = $1 AND p.member_id = $2
         AND p.cancelled_at IS NULL AND p.valid_from <= clock_timestamp()
         AND (p.valid_to IS NULL OR p.valid_to > clock_timestamp())
         AND (
           (p.scope_type = 'COMPANY' AND p.action = '*' AND p.resource_type = '*')
           OR (p.action = 'manage' AND p.resource_type IN ('seat_assignment', 'company', 'settings', '*'))
           OR g.rank_no >= 80
         )
     ) AS is_admin`,
    [companyId, memberId],
  );
  if (!res.rows[0]?.is_admin) {
    throw new HttpError(403, 'FORBIDDEN', '좌석 이관은 관리자 또는 대표자만 실행할 수 있습니다');
  }
}

function rethrowLicenseError(err: unknown): never {
  if (err instanceof HttpError) throw err;
  if (err instanceof LicenseClientError) {
    throw new HttpError(err.statusCode, err.code, err.publicMessage);
  }
  throw new HttpError(502, 'LICENSE_ERROR', '라이선스 처리 중 오류가 발생했습니다');
}

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  successStatus: 200,
  handler: async (ctx) => {
    try {
      return await getLicenseStatus({ ticket: readLicenseTicket(ctx.req), deviceFingerprint: computeDeviceFingerprint() });
    } catch (err) {
      rethrowLicenseError(err);
    }
  },
});

export const POST = defineRoute({
  method: 'POST',
  schema: postLicenseSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const input = ctx.input;
    try {
      if (input.action === 'ACTIVATE') {
        return await activateLicenseCode({
          user_id: ctx.authUser.id,
          code: input.code,
          companyHint: await readCompanyLegalName(ctx.client, ctx.companyId),
          deviceFingerprint: computeDeviceFingerprint(),
        });
      }
      await assertOwnerOrAdmin(ctx.client, ctx.companyId, ctx.memberId);
      const token = readLicenseTicket(ctx.req);
      if (!token) throw new HttpError(403, 'LICENSE_TICKET_REQUIRED', '라이선스 로그인이 필요합니다. 다시 로그인해 주세요');
      return await transferLicenseSeat({ token, fromUserId: input.fromUserId, toUserId: input.toUserId, reason: input.reason });
    } catch (err) {
      rethrowLicenseError(err);
    }
  },
});
