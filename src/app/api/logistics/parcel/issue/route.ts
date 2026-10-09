import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { parseIssueInput } from '@/lib/logistics/parcel/issueInput';
import { issueParcel } from '@/services/logistics/parcelIssue';

const ERROR_MESSAGES: Record<string, string> = {
  PAYLOAD_TOO_LARGE: '요청 본문 크기가 16KB를 초과했습니다.',
  INVALID_JSON: '유효한 JSON 본문이 필요합니다.',
  UNAUTHORIZED: '인증이 필요합니다.',
  INVALID_INPUT: '입력값이 올바르지 않습니다.',
  PARCEL_FORBIDDEN: '택배 송장 발행 권한이 없습니다.',
  SHIPMENT_NOT_FOUND: '출하 문서를 찾을 수 없습니다.',
  NOT_FOUND: '출하 문서를 찾을 수 없습니다.',
  FORBIDDEN: '접근 권한이 없습니다.',
  BRANCH_MISMATCH: '해당 지점의 출하 문서에 접근할 수 없습니다.',
  IDEMPOTENCY_KEY_MISSING: 'Idempotency-Key 헤더가 필요합니다.',
  IDEMPOTENCY_KEY_INVALID: '유효한 Idempotency-Key 헤더가 필요합니다.',
  IDEMPOTENCY_KEY_REUSED: '이미 다른 요청에 사용된 Idempotency-Key 입니다.',
  CONTRACT_NOT_APPROVED: '택배 계약이 승인되지 않았거나 비활성 상태입니다.',
  INVALID_STATUS: '송장을 발행할 수 없는 출하 상태입니다.',
  MAX_WAYBILLS_EXCEEDED: '송장 발행 가능 최대 건수(20건)를 초과했습니다.',
  CONTRACT_BUSY: '해당 택배사의 동시 진행 건수 상한을 초과했습니다.',
  ISSUE_UNRESOLVED: '해당 출하에 아직 미해결된 송장 발행 건이 있습니다.',
  INSUFFICIENT_COINS: 'AI 코인 잔액이 부족합니다.',
  PARCEL_ISSUE_PAUSED: '택배 송장 발행이 일시 중단되었습니다.',
  PARCEL_PROVIDER_OFF: '택배사 연동이 꺼져 있습니다.',
  RATE_LIMIT_EXCEEDED: '요청 속도 한도를 초과했습니다.',
};

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > 16384) {
      return NextResponse.json(
        { error: ERROR_MESSAGES.PAYLOAD_TOO_LARGE, code: 'PAYLOAD_TOO_LARGE' },
        { status: 413 }
      );
    }

    const auth = await verifyUser(req);
    if (auth.error || !auth.userData) {
      return NextResponse.json(
        { error: ERROR_MESSAGES.UNAUTHORIZED, code: 'UNAUTHORIZED' },
        { status: auth.status || 401 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: ERROR_MESSAGES.INVALID_JSON, code: 'INVALID_JSON' },
        { status: 400 }
      );
    }

    const parsed = parseIssueInput(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: ERROR_MESSAGES.INVALID_INPUT, code: parsed.code },
        { status: parsed.status }
      );
    }

    const idempotencyKey =
      req.headers.get('idempotency-key') || req.headers.get('x-idempotency-key') || '';

    const actor = {
      uid: auth.uid,
      company_code: auth.userData.company_code,
      userData: auth.userData,
    };

    const res = await issueParcel(db, actor, parsed.data, idempotencyKey);
    return NextResponse.json(res.body, { status: res.status });
  } catch (thrown: unknown) {
    const t = thrown as Record<string, unknown> | null;
    const status = typeof t?.status === 'number' ? t.status : 500;
    let code = typeof t?.code === 'string' ? t.code : '';
    if (!code) {
      if (status === 404) code = 'NOT_FOUND';
      else if (status === 403) code = 'FORBIDDEN';
      else if (status === 400) code = 'BAD_REQUEST';
      else code = 'INTERNAL_SERVER_ERROR';
    }
    const error = ERROR_MESSAGES[code] || '요청 처리 중 오류가 발생했습니다.';
    const headers: Record<string, string> = {};
    if (status === 429) {
      headers['Retry-After'] = String(t?.retryAfterSec ?? 60);
    }
    return NextResponse.json({ error, code }, { status, headers });
  }
}
