import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runDispatchRoute } from '@/lib/dispatch/dispatchRoute';
import { reissueDriverLink } from '@/services/logistics/dispatchLinkReissue';
import { driverLinkBaseUrl } from '@/lib/dispatch/driverLinkDoc';
import { smsModeFromEnv } from '@/lib/sms/smsMode';
import { writeEvent } from '@/lib/audit/accessLog';
import { buildApiEvent } from '@/lib/audit/accessLogEntry';
import { requestPathname } from '@/lib/audit/accessLogScope';
import { getClientIp } from '@/lib/http/clientIp';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  return runDispatchRoute(
    req,
    context,
    async ({ cc, id, uid, userData }) => {
      try {
        await writeEvent(
          cc,
          uid,
          userData as any,
          buildApiEvent({
            method: 'POST',
            pathname: requestPathname(req),
            ip: getClientIp(req),
            gateResult: 'OK',
          }),
          req,
          { throwOnError: true }
        );
      } catch {
        return {
          status: 503,
          body: {
            error: '접속기록을 남기지 못해 링크를 만들지 않았습니다.',
            code: 'ACCESS_LOG_FAILED',
          },
        };
      }

      const body = await req.json().catch(() => ({}));
      const result = await reissueDriverLink(
        db,
        cc,
        id,
        body,
        { uid, userData },
        {
          mode: 'COPY',
          baseUrl: driverLinkBaseUrl(process.env.NEXT_PUBLIC_SITE_URL),
          smsMode: smsModeFromEnv(process.env),
          now: new Date(),
        }
      );

      return { status: 200, body: result };
    },
    '기사 링크 복사 처리 중 서버 오류가 발생했습니다.'
  );
}
