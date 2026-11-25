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

export const runtime = 'nodejs';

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

function readCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name && rest.length > 0) return decodeURIComponent(rest.join('='));
  }
  return undefined;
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
    const ticket =
      ctx.req.headers.get('x-license-ticket')?.trim() ||
      readCookieValue(ctx.req.headers.get('cookie'), 'cobil_license_ticket');
    const deviceFingerprint = ctx.req.headers.get('x-device-fingerprint')?.trim() || undefined;
    try {
      return await getLicenseStatus({ ticket, deviceFingerprint });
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
          companyHint: input.companyHint ?? ctx.companyId,
          deviceFingerprint: input.deviceFingerprint,
        });
      }
      await assertOwnerOrAdmin(ctx.client, ctx.companyId, ctx.memberId);
      return await transferLicenseSeat({
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        reason: input.reason,
        operatorId: ctx.authUser.id,
        companyHint: input.companyHint ?? ctx.companyId,
      });
    } catch (err) {
      rethrowLicenseError(err);
    }
  },
});
