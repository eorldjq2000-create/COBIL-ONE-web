import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import {
  validateTicketId,
  validateReply,
  buildReplyNotification,
} from '@/lib/support/supportReply';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(request);
  } catch (err: any) {
    const msg = err.message || 'AUTH_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(msg, status);
  }

  const { id: ticketId } = await params;
  const idValidation = validateTicketId(ticketId);
  if (!idValidation.valid) {
    return createErrorResponse(idValidation.error || '유효하지 않은 문의 ID입니다.', 400);
  }

  const rateLimit = await checkRateLimit(`admin_support_reply_${adminSession.uid}`, 60, 3600);
  if (!rateLimit.success) {
    return NextResponse.json(
      { error: 'RATE_LIMIT_EXCEEDED: Too many requests.' },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const replyValidation = validateReply(body?.reply);
  if (!replyValidation.valid) {
    return createErrorResponse(replyValidation.error || '답변 내용이 올바르지 않습니다.', 400);
  }
  const validReply = replyValidation.value;

  let isFirst = false;
  let shouldNotify = false;
  let targetTicket: any = null;

  try {
    const txResult = await adminDb.runTransaction(async (transaction) => {
      // 1. READ ticket
      const ticketRef = adminDb.collection('SupportTickets').doc(ticketId);
      const ticketDoc = await transaction.get(ticketRef);
      if (!ticketDoc.exists) {
        throw new Error('TICKET_NOT_FOUND');
      }

      const ticketData = ticketDoc.data() || {};
      const first = ticketData.status !== 'closed';

      // 2. READ customer user doc (ALL READS BEFORE WRITES)
      let notify = false;
      const customerUid = typeof ticketData.uid === 'string' ? ticketData.uid.trim() : '';
      let userRef: FirebaseFirestore.DocumentReference | null = null;
      if (first && customerUid.length > 0) {
        userRef = adminDb.collection('Users').doc(customerUid);
        const userDoc = await transaction.get(userRef);
        if (userDoc.exists) {
          notify = true;
        }
      }

      // 3. WRITE ticket update
      const updateData: Record<string, any> = {
        reply: validReply,
        status: 'closed',
        replied_at: FieldValue.serverTimestamp(),
        replied_by: adminSession.uid,
        replied_by_email: adminSession.email,
      };
      if (first) {
        updateData.first_replied_at = FieldValue.serverTimestamp();
      }
      transaction.update(ticketRef, updateData);

      // 4. WRITE notification if first reply and user exists
      if (notify && userRef) {
        const notif = buildReplyNotification(ticketId, ticketData.title || '');
        const notifRef = userRef.collection('Notifications').doc(notif.docId);
        transaction.set(notifRef, {
          ...notif.data,
          created_at: FieldValue.serverTimestamp(),
        });
      }

      return {
        isFirst: first,
        notified: notify,
        ticketData,
      };
    });

    isFirst = txResult.isFirst;
    shouldNotify = txResult.notified;
    targetTicket = txResult.ticketData;
  } catch (err: any) {
    if (err.message === 'TICKET_NOT_FOUND') {
      return createErrorResponse('NOT_FOUND: 문의를 찾을 수 없습니다.', 404);
    }
    console.error('[SUPPORT_TICKET_REPLY_TRANSACTION_ERROR]', err);
    return createErrorResponse(
      'TRANSACTION_FAILED: ' + (err.message || '서버 오류가 발생했습니다.'),
      500
    );
  }

  // 5. Audit Logging after commit
  const actionType = isFirst ? 'SUPPORT_TICKET_REPLY' : 'SUPPORT_TICKET_REPLY_EDIT';
  const audited = await logAuditEvent(actionType, adminSession, {
    targetId: ticketId,
    customer_uid: targetTicket?.uid ?? null,
    company_code: targetTicket?.company_code ?? null,
    reply: validReply,
    reply_length: validReply.length,
    notified: shouldNotify,
  });

  return NextResponse.json({
    success: true,
    first: isFirst,
    notified: shouldNotify,
    audited,
  });
}
