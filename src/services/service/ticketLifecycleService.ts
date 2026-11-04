import { AssignTicketInput, CompleteTicketInput, ServiceTicket } from '@/lib/service/types';
import { assertValidTransition } from '@/lib/service/ticketTransitions';

export async function assignServiceTicket(
  db: any,
  company_code: string,
  ticketId: string,
  input: AssignTicketInput,
  actor: { uid: string; name?: string }
): Promise<ServiceTicket> {
  const ticketRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc(ticketId);
  const nowIso = new Date().toISOString();

  let updatedTicket: ServiceTicket | null = null;
  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('AS 티켓을 찾을 수 없습니다.');
    const ticket = snap.data() as ServiceTicket;
    assertValidTransition(ticket.status, 'ASSIGNED');

    const patch: Partial<ServiceTicket> = {
      assignee_uid: input.assignee_uid,
      assignee_name: input.assignee_name,
      mode: input.mode || ticket.mode,
      status: 'ASSIGNED',
      history: [
        ...(ticket.history || []),
        {
          at: nowIso,
          action: 'ASSIGNED',
          by: actor.name || actor.uid,
          note: input.note || `담당자: ${input.assignee_name || input.assignee_uid}`,
        },
      ],
      updated_at: nowIso,
    };
    tx.update(ticketRef, patch);
    updatedTicket = { ...ticket, ...patch, id: ticketId };
  });

  return updatedTicket!;
}

export async function completeServiceTicket(
  db: any,
  company_code: string,
  ticketId: string,
  input: CompleteTicketInput,
  actor: { uid: string; name?: string }
): Promise<ServiceTicket> {
  const ticketRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc(ticketId);
  const nowIso = new Date().toISOString();

  let updatedTicket: ServiceTicket | null = null;
  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('AS 티켓을 찾을 수 없습니다.');
    const ticket = snap.data() as ServiceTicket;
    assertValidTransition(ticket.status, 'DONE');

    const laborMinutes = Math.max(0, Math.floor(Number(input.labor_minutes) || 0));
    const laborRate = Math.max(0, Math.floor(Number(input.labor_rate) || 0));

    const patch: Partial<ServiceTicket> = {
      labor_minutes: laborMinutes,
      labor_rate: laborRate,
      status: 'DONE',
      history: [
        ...(ticket.history || []),
        {
          at: nowIso,
          action: 'COMPLETED',
          by: actor.name || actor.uid,
          note: input.note || `공임시간: ${laborMinutes}분`,
        },
      ],
      updated_at: nowIso,
    };
    tx.update(ticketRef, patch);
    updatedTicket = { ...ticket, ...patch, id: ticketId };
  });

  return updatedTicket!;
}
