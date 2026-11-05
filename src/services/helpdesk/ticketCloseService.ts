import { CloseTicketInput, InternalTicket } from '@/lib/helpdesk/types';
import { assertValidTransition } from '@/lib/helpdesk/ticketTransitions';
import { calculateTotalCost } from '@/lib/helpdesk/costCalculator';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { toKstDateString } from '@/lib/kst';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function closeTicket(
  db: any,
  company_code: string,
  ticketId: string,
  input: CloseTicketInput,
  actor: { uid: string; name?: string },
  hasFinanceSubscription = false
): Promise<InternalTicket> {
  const ticketRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets')
    .doc(ticketId);

  const now = new Date();
  const nowIso = now.toISOString();
  const billingDate = input.billing_date || toKstDateString(now);

  let updatedTicket = null as InternalTicket | null;
  let journalId: string | undefined;

  await db.runTransaction(async (tx: any) => {
    const snap = await tx.get(ticketRef);
    if (!snap.exists) throw new Error('티켓을 찾을 수 없습니다.');
    const data = snap.data() as InternalTicket;

    if (data.status === 'CLOSED') {
      const err: any = new Error('이미 종결된 티켓입니다.');
      err.code = 'ALREADY_CLOSED';
      err.status = 409;
      throw err;
    }

    assertValidTransition(data.status, 'CLOSED');

    const costItems = input.cost_items || data.cost_items || [];
    const cost = calculateTotalCost(costItems);

    if (cost.totalAmount > 0) {
      // 회계 마감 잠금 검증
      await assertMonthOpen(db, company_code, billingDate, tx);

      if (hasFinanceSubscription) {
        journalId = `hd_${ticketId}`;
        const journalRef = db
          .collection('Companies')
          .doc(company_code)
          .collection('JournalEntries')
          .doc(journalId);

        const journalData = {
          date: billingDate,
          description: `[헬프데스크비용] ${data.ticket_no} ${data.title}`,
          status: 'POSTED',
          total_amount: cost.totalAmount,
          lines: [
            {
              account_code: '120',
              account_name: '미수금',
              debit: cost.totalAmount,
              credit: 0,
            },
            {
              account_code: '411',
              account_name: '서비스매출',
              debit: 0,
              credit: cost.supplyAmount,
            },
            ...(cost.vatAmount > 0
              ? [
                  {
                    account_code: '255',
                    account_name: '부가세예수금',
                    debit: 0,
                    credit: cost.vatAmount,
                  },
                ]
              : []),
          ],
          ref_type: 'HELPDESK_TICKET',
          ref_id: ticketId,
          created_at: nowIso,
          created_by: actor.uid,
        };

        tx.set(journalRef, journalData);
      }
    }

    let satisfaction: any = data.satisfaction;
    if (input.satisfaction) {
      satisfaction = {
        rating: Math.min(5, Math.max(1, input.satisfaction.rating)),
        submitted_at: nowIso,
        ...(input.satisfaction.feedback !== undefined ? { feedback: input.satisfaction.feedback } : {}),
      };
    }

    const history = [
      ...(data.history || []),
      {
        at: nowIso,
        action: 'CLOSED',
        by: actor.name || actor.uid,
        note:
          input.note ||
          `티켓 종결${cost.totalAmount > 0 ? ` (정산: ${cost.totalAmount} 원)` : ''}`,
      },
    ];

    const patch: Partial<InternalTicket> = {
      status: 'CLOSED',
      closed_at: nowIso,
      cost_items: costItems,
      total_cost: cost.totalAmount,
      history,
      updated_at: nowIso,
      ...(satisfaction !== undefined ? { satisfaction } : {}),
      ...(journalId || data.invoice_ref ? { invoice_ref: journalId || data.invoice_ref } : {}),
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
      changesAfter: {
        status: 'CLOSED',
        total_cost: updatedTicket?.total_cost,
        invoice_ref: journalId,
      },
    });
  } catch (err) {
    console.error('[HD-1] logWORMEvent failed (non-blocking):', err);
  }

  return updatedTicket!;
}
