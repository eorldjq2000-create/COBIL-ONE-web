import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { cancelIssue } from '@/services/logistics/parcelCancel';

const ERROR_MESSAGES: Record<string, string> = {
  PAYLOAD_TOO_LARGE: '요청 본문 크기가 4KB를 초과했습니다.',
  UNAUTHORIZED: '인증이 필요합니다.',
  INVALID_INPUT: '입력값이 올바르지 않습니다.',
  INVALID_IDEMPOTENCY_KEY: '유효한 Idempotency-Key 헤더가 필요합니다.',
  PARCEL_FORBIDDEN: '택배 송장 관리 권한이 없습니다.',
  SHIPMENT_NOT_FOUND: '출하 문서를 찾을 수 없습니다.',
  ISSUE_NOT_FOUND: '발행 건을 찾을 수 없습니다.',
  NOT_FOUND: '문서를 찾을 수 없습니다.',
  FORBIDDEN: '접근 권한이 없습니다.',
  BRANCH_MISMATCH: '해당 지점의 출하 문서에 접근할 수 없습니다.',
  INVALID_STATUS: '현재 상태에서는 처리할 수 없습니다.',
  CANCEL_REJECTED: '업체에서 취소를 거부했습니다.',
  IDEMPOTENCY_KEY_REUSED: '이미 사용된 멱등 키입니다.',
  IDEMPOTENCY_SCHEMA_MISMATCH: '멱등 스키마가 일치하지 않습니다.',
  RATE_LIMITED: '요청 속도 한도를 초과했습니다.',
  RATE_LIMIT_EXCEEDED: '요청 속도 한도를 초과했습니다.',
  REFUND_INVARIANT_BROKEN: '환불 처리 중 무결성 오류가 발생했습니다.',
  INTERNAL_SERVER_ERROR: '요청 처리 중 오류가 발생했습니다.',
};

type RouteContext = { params: Promise<{ issueId: string }> | { issueId: string } };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > 4096) {
      return NextResponse.json({ error: ERROR_MESSAGES.PAYLOAD_TOO_LARGE, code: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
    }

    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: ERROR_MESSAGES.UNAUTHORIZED, code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const resolvedParams = await Promise.resolve(context.params);
    const issueId = resolvedParams.issueId;
    if (!/^[0-9a-f]{64}_[0-9]{1,2}$/.test(issueId)) {
      return NextResponse.json({ error: ERROR_MESSAGES.ISSUE_NOT_FOUND, code: 'ISSUE_NOT_FOUND' }, { status: 404 });
    }

    const idemHeader = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    const cc = auth.userData.company_code;
    const actor = { uid: auth.uid, company_code: cc, userData: auth.userData };

    const res = await cancelIssue(db, actor, {
      cc,
      issueId,
      idemHeader,
      nowMs: Date.now(),
    });

    return NextResponse.json(res.body, { status: res.status });
  } catch (caught: unknown) {
    const t = caught as Record<string, unknown> | null;
    const status = typeof t?.status === 'number' ? t.status : 500;
    let code = typeof t?.code === 'string' ? t.code : '';
    if (status >= 500) {
      code = 'INTERNAL_SERVER_ERROR';
      console.error('[parcel] cancel route error code:', code);
    } else if (!code) {
      if (status === 404) code = 'NOT_FOUND';
      else if (status === 403) code = 'FORBIDDEN';
      else if (status === 400) code = 'BAD_REQUEST';
      else code = 'INTERNAL_SERVER_ERROR';
    }
    const error = ERROR_MESSAGES[code] || '요청 처리 중 오류가 발생했습니다.';
    const body: Record<string, any> = { error, code };
    if (typeof t?.reason_code === 'string') {
      body.reason_code = t.reason_code;
    }
    if (typeof t?.state === 'string') {
      body.state = t.state;
    }
    return NextResponse.json(body, { status });
  }
}
