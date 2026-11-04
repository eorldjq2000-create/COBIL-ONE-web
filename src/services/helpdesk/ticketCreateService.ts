import { CreateTicketInput, InternalTicket } from '@/lib/helpdesk/types';
import { calculateSlaDue } from '@/lib/helpdesk/slaCalculator';
import { generateHelpdeskTicketNumber } from './ticketNumber';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function createInternalTicket(
  db: any,
  company_code: string,
  input: CreateTicketInput,
  actor: {
    uid: string;
    name?: string;
    email?: string;
    department?: string;
    branch_uid?: string;
  }
): Promise<InternalTicket> {
  const collectionRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets');
  const ticketRef = collectionRef.doc();
  const ticketId = ticketRef.id;

  const now = new Date();
  const nowIso = now.toISOString();
  const slaDue = calculateSlaDue(now, input.priority).toISOString();

  let createdTicket = null as InternalTicket | null;

  await db.runTransaction(async (tx: any) => {
    const ticketNo = await generateHelpdeskTicketNumber(
      db,
      company_code,
      now,
      tx
    );

    const ticketData: Omit<InternalTicket, 'id'> = {
      ticket_no: ticketNo,
      category: input.category,
      priority: input.priority,
      status: 'OPEN',
      title: input.title.trim(),
      content: input.content.trim(),
      requester: {
        uid: actor.uid,
        name: actor.name || '요청자',
        email: actor.email,
        department: actor.department,
        branch_uid: input.branch_uid || actor.branch_uid,
      },
      sla_due: slaDue,
      comments: [],
      history: [
        {
          at: nowIso,
          action: 'CREATED',
          by: actor.name || actor.uid,
          note: '티켓이 접수되었습니다.',
        },
      ],
      branch_uid: input.branch_uid || actor.branch_uid,
      created_at: nowIso,
      updated_at: nowIso,
    };

    tx.set(ticketRef, ticketData);
    createdTicket = { id: ticketId, ...ticketData };
  });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'CREATE',
      targetModule: 'HELPDESK',
      targetId: ticketId,
      changesAfter: { ticket_no: createdTicket?.ticket_no, title: input.title },
    });
  } catch (err) {
    console.error('[HD-1] logWORMEvent failed (non-blocking):', err);
  }

  return createdTicket!;
}
