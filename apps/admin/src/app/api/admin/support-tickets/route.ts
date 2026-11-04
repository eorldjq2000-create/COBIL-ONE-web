import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import {
  parseListQuery,
  filterTickets,
  SupportTicketItem,
} from '@/lib/support/supportReply';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toMillis(val: any): number | null {
  if (!val) return null;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (typeof val.seconds === 'number') {
    return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1000000);
  }
  if (typeof val._seconds === 'number') return val._seconds * 1000;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  return null;
}

export async function GET(request: NextRequest) {
  try {
    await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const queryValidation = parseListQuery(request.nextUrl.searchParams);
  if (!queryValidation.valid) {
    return createErrorResponse(queryValidation.error || '잘못된 요청 파라미터입니다.', 400);
  }

  try {
    // ponytail: 최근 300건 메모리 필터, 문의가 월 수백 건을 넘으면 status+created_at 복합 인덱스(두 앱 indexes 동시 추가)로 전환
    const snapshot = await adminDb
      .collection('SupportTickets')
      .orderBy('created_at', 'desc')
      .limit(300)
      .get();

    const rawTickets: SupportTicketItem[] = snapshot.docs.map((doc) => {
      const data = doc.data() || {};
      return {
        id: doc.id,
        uid: typeof data.uid === 'string' ? data.uid : '',
        email: typeof data.email === 'string' ? data.email : '',
        user_name: typeof data.user_name === 'string' ? data.user_name : '',
        company_code: data.company_code ?? null,
        company_name: data.company_name ?? null,
        title: typeof data.title === 'string' ? data.title : '',
        content: typeof data.content === 'string' ? data.content : '',
        status: data.status || 'open',
        reply: data.reply ?? null,
        created_at_ms: toMillis(data.created_at) ?? Date.now(),
        replied_at_ms: toMillis(data.replied_at),
        replied_by_email: data.replied_by_email ?? null,
      };
    });

    const filteredTickets = filterTickets(rawTickets, queryValidation.filter);

    return NextResponse.json({
      tickets: filteredTickets,
      truncated: snapshot.docs.length >= 300,
    });
  } catch (err: any) {
    console.error('[SUPPORT_TICKETS_GET_ERROR]', err);
    return createErrorResponse(err.message || '티켓 목록 조회 중 오류가 발생했습니다.', 500);
  }
}
