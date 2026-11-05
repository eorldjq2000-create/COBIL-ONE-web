import {
  AssignTicketInput,
  HelpdeskComment,
  HelpdeskStatus,
  InternalTicket,
} from '@/lib/helpdesk/types';
import { assertValidTransition } from '@/lib/helpdesk/ticketTransitions';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function assignTicket(
  db: any,
  company_code: string,
  ticketId: string,
  input: AssignTicketInput,
  actor: { uid: string; name?: string }
): Promise<InternalTicket> {
  const ticketRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets')
    .doc(ticketId);
  const nowIso = new Date().toISOString();
  let updatedTicket = null as InternalTicket | null;

  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('티켓을 찾을 수 없습니다.');
    const data = snap.data() as InternalTicket;

    const nextStatus: HelpdeskStatus = data.status === 'OPEN' ? 'ASSIGNED' : data.status;
    assertValidTransition(data.status, nextStatus);

    const history = [
      ...(data.history || []),
      {
        at: nowIso,
        action: 'ASSIGNED',
        by: actor.name || actor.uid,
        note: `담당자 배정: ${input.assignee_name}${input.note ? ` (${input.note})` : ''}`,
      },
    ];

    const patch: Partial<InternalTicket> = {
      assignee: {
        uid: input.assignee_uid,
        name: input.assignee_name,
        ...(input.assignee_email !== undefined ? { email: input.assignee_email } : {}),
        ...(input.assignee_department !== undefined ? { department: input.assignee_department } : {}),
      },
      status: nextStatus,
      history,
      updated_at: nowIso,
    };

    tx.update(ticketRef, patch);
    updatedTicket = { ...data, ...patch, id: ticketId };
  });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'UPDATE',
      targetModule: 'HELPDESK',
      targetId: ticketId,
      changesAfter: { assignee: input.assignee_name, status: updatedTicket?.status },
    });
  } catch (err) {
    console.error('[HD-1] logWORMEvent failed (non-blocking):', err);
  }

  return updatedTicket!;
}

export async function transitionTicketStatus(
  db: any,
  company_code: string,
  ticketId: string,
  nextStatus: HelpdeskStatus,
  note: string | undefined,
  actor: { uid: string; name?: string }
): Promise<InternalTicket> {
  const ticketRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets')
    .doc(ticketId);
  const nowIso = new Date().toISOString();
  let updatedTicket = null as InternalTicket | null;

  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('티켓을 찾을 수 없습니다.');
    const data = snap.data() as InternalTicket;

    assertValidTransition(data.status, nextStatus);

    const history = [
      ...(data.history || []),
      {
        at: nowIso,
        action: nextStatus,
        by: actor.name || actor.uid,
        note: note || `상태 변경: ${data.status} -> ${nextStatus}`,
      },
    ];

    const patch: Partial<InternalTicket> = {
      status: nextStatus,
      history,
      updated_at: nowIso,
      ...(nextStatus === 'RESOLVED' ? { resolved_at: nowIso } : {}),
    };

    tx.update(ticketRef, patch);
    updatedTicket = { ...data, ...patch, id: ticketId };
  });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'UPDATE',
      targetModule: 'HELPDESK',
      targetId: ticketId,
      changesAfter: { status: nextStatus },
    });
  } catch (err) {
    console.error('[HD-1] logWORMEvent failed (non-blocking):', err);
  }

  return updatedTicket!;
}

export async function addTicketComment(
  db: any,
  company_code: string,
  ticketId: string,
  content: string,
  isInternal = false,
  actor: { uid: string; name?: string }
): Promise<InternalTicket> {
  const ticketRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets')
    .doc(ticketId);
  const nowIso = new Date().toISOString();
  let updatedTicket = null as InternalTicket | null;

  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('티켓을 찾을 수 없습니다.');
    const data = snap.data() as InternalTicket;

    const newComment: HelpdeskComment = {
      id: `c_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      author_uid: actor.uid,
      author_name: actor.name || '사용자',
      content: content.trim(),
      created_at: nowIso,
      is_internal: isInternal,
    };

    const history = [
      ...(data.history || []),
      {
        at: nowIso,
        action: 'COMMENT_ADDED',
        by: actor.name || actor.uid,
        note: isInternal ? '내부 메모 등록' : '답변 등록',
      },
    ];

    const patch: Partial<InternalTicket> = {
      comments: [...(data.comments || []), newComment],
      history,
      updated_at: nowIso,
    };

    tx.update(ticketRef, patch);
    updatedTicket = { ...data, ...patch, id: ticketId };
  });

  return updatedTicket!;
}
