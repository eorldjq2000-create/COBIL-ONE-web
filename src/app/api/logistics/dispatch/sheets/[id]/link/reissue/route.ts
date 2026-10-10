import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runDispatchRoute } from '@/lib/dispatch/dispatchRoute';
import { reissueDriverLink } from '@/services/logistics/dispatchLinkReissue';
import { driverLinkBaseUrl } from '@/lib/dispatch/driverLinkDoc';
import { smsModeFromEnv } from '@/lib/sms/smsMode';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  return runDispatchRoute(
    req,
    context,
    async ({ cc, id, uid, userData }) => {
      const body = await req.json().catch(() => ({}));
      const result = await reissueDriverLink(
        db,
        cc,
        id,
        body,
        { uid, userData },
        {
          mode: 'SMS',
          baseUrl: driverLinkBaseUrl(process.env.NEXT_PUBLIC_SITE_URL),
          smsMode: smsModeFromEnv(process.env),
          now: new Date(),
        }
      );

      if (result.mode === 'SMS' && result.sms_code === 'INSUFFICIENT_COINS') {
        return {
          status: 402,
          body: {
            ...result,
            error: '문자 코인이 부족합니다. 링크 복사로 전달하세요.',
            code: 'INSUFFICIENT_COINS',
          },
        };
      }

      return { status: 200, body: result };
    },
    '기사 링크 재발급 처리 중 서버 오류가 발생했습니다.'
  );
}
