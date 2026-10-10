import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { canIssueParcel } from '@/lib/logistics/parcel/canIssueParcel';
import { checkParcelRequestLimit } from '@/lib/logistics/parcelRateLimit';
import { validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';
import { resolveIssue } from '@/services/logistics/parcelResolve';

const ERROR_MESSAGES: Record<string, string> = {
  PAYLOAD_TOO_LARGE: '요청 본문 크기가 4KB를 초과했습니다.',
  INVALID_JSON: '유효한 JSON 본문이 필요합니다.',
  UNAUTHORIZED: '인증이 필요합니다.',
  INVALID_INPUT: '입력값이 올바르지 않습니다.',
  PARCEL_FORBIDDEN: '택배 송장 관리 권한이 없습니다.',
  SHIPMENT_NOT_FOUND: '출하 문서를 찾을 수 없습니다.',
  ISSUE_NOT_FOUND: '발행 건을 찾을 수 없습니다.',
  NOT_FOUND: '문서를 찾을 수 없습니다.',
  FORBIDDEN: '접근 권한이 없습니다.',
  BRANCH_MISMATCH: '해당 지점의 출하 문서에 접근할 수 없습니다.',
  INVALID_STATUS: '현재 상태에서는 처리할 수 없습니다.',
  RATE_LIMITED: '요청 속도 한도를 초과했습니다.',
  RATE_LIMIT_EXCEEDED: '요청 속도 한도를 초과했습니다.',
  PARCEL_PROVIDER_OFF: '택배사 연동이 꺼져 있습니다.',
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

    const cc = auth.userData.company_code;
    const issueSnap = await db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId).get();
    if (!issueSnap.exists) {
      return NextResponse.json({ error: ERROR_MESSAGES.ISSUE_NOT_FOUND, code: 'ISSUE_NOT_FOUND' }, { status: 404 });
    }
    const issueData = issueSnap.data();

    const shipSnap = await db.collection('Companies').doc(cc).collection('Shipments').doc(issueData.shipment_id).get();
    if (!shipSnap.exists) {
      return NextResponse.json({ error: ERROR_MESSAGES.SHIPMENT_NOT_FOUND, code: 'SHIPMENT_NOT_FOUND' }, { status: 404 });
    }
    const shipData = shipSnap.data() || {};

    try {
      validateOrderBranchPermission(shipData, auth.userData.branch || '', auth.userData.role || '', auth.userData.rank || '사원');
    } catch {
      return NextResponse.json({ error: ERROR_MESSAGES.BRANCH_MISMATCH, code: 'BRANCH_MISMATCH' }, { status: 403 });
    }

    const allowed = await canIssueParcel({ uid: auth.uid, company_code: cc, userData: auth.userData }, db);
    if (!allowed) {
      return NextResponse.json({ error: ERROR_MESSAGES.PARCEL_FORBIDDEN, code: 'PARCEL_FORBIDDEN' }, { status: 403 });
    }

    const nowMs = Date.now();
    const limitRes = await checkParcelRequestLimit('issue_resolve', { cc, uid: auth.uid }, nowMs);
    if (!limitRes.ok) {
      return NextResponse.json(
        { error: ERROR_MESSAGES.RATE_LIMIT_EXCEEDED, code: limitRes.code },
        { status: 429, headers: { 'Retry-After': String(limitRes.retryAfterSec) } }
      );
    }

    const actor = { uid: auth.uid, company_code: cc, userData: auth.userData };
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs });
    return NextResponse.json(res.body, { status: res.status });
  } catch (thrown: unknown) {
    const t = thrown as Record<string, unknown> | null;
    const status = typeof t?.status === 'number' ? t.status : 500;
    let code = typeof t?.code === 'string' ? t.code : '';
    if (status >= 500) {
      code = 'INTERNAL_SERVER_ERROR';
      console.error('[parcel] resolve route error code:', code);
    } else if (!code) {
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
