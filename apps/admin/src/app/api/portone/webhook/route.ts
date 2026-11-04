import { NextResponse } from 'next/server';

/**
 * D6: 관리자 포트원 웹훅 통합(단일 원본).
 * 포트원 웹훅은 고객 앱(MY-DB /api/portone/webhook)에서 전담 처리하므로,
 * 관리자 웹훅 엔드포인트는 410 Gone (WEBHOOK_MOVED)을 반환합니다.
 * 포트원 콘솔에서 웹훅 URL을 고객 앱 엔드포인트로 설정해야 합니다.
 */
export async function POST(req: Request) {
  return NextResponse.json(
    {
      code: 'WEBHOOK_MOVED',
      message: 'PortOne webhook has been unified into customer app (MY-DB /api/portone/webhook). Please update webhook URL in PortOne console.',
    },
    { status: 410 }
  );
}
