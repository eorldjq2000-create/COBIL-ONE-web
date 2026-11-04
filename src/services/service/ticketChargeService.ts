import { ChargeTicketInput, ServiceTicket } from '@/lib/service/types';
import { assertValidTransition } from '@/lib/service/ticketTransitions';
import { calculateServiceCharge } from '@/lib/service/chargeCalculator';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { toKstDateString } from '@/lib/kst';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function chargeServiceTicket(
  db: any,
  company_code: string,
  ticketId: string,
  input: ChargeTicketInput,
  actor: { uid: string; name?: string; role?: string },
  hasFinanceSubscription = false
): Promise<ServiceTicket> {
  const ticketRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc(ticketId);
  const now = new Date();
  const nowIso = now.toISOString();
  const billingDate = input.billing_date || toKstDateString(now);

  let updatedTicket: ServiceTicket | null = null;
  let journalId: string | undefined;

  await db.runTransaction(async (tx: any) => {
    const ticketSnap = await tx.get(ticketRef);
    if (!ticketSnap.exists) {
      throw new Error('AS 티켓을 찾을 수 없습니다.');
    }
    const ticketData = ticketSnap.data() as ServiceTicket;
    assertValidTransition(ticketData.status, 'CLOSED');

    // 유상 청구 시 회계 마감 잠금 검사
    await assertMonthOpen(db, company_code, billingDate, tx);

    const charge = calculateServiceCharge(
      ticketData.parts || [],
      ticketData.labor_minutes || 0,
      ticketData.labor_rate || 0
    );

    if (hasFinanceSubscription && charge.totalAmount > 0) {
      const journalRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
      journalId = journalRef.id;

      const journalData = {
        date: billingDate,
        description: `[AS유상청구] ${ticketData.no} (${ticketData.client_name || '고객'})`,
        status: 'POSTED',
        total_amount: charge.totalAmount,
        lines: [
          // 차변: 외상매출금 / 미수금 (120)
          { account_code: '120', account_name: '미수금', debit: charge.totalAmount, credit: 0 },
          // 대변: AS서비스매출 (411)
          { account_code: '411', account_name: '서비스매출', debit: 0, credit: charge.supplyAmount },
          // 대변: 부가세예수금 (255)
          ...(charge.vatAmount > 0
            ? [{ account_code: '255', account_name: '부가세예수금', debit: 0, credit: charge.vatAmount }]
            : []),
        ],
        ref_type: 'SERVICE_TICKET',
        ref_id: ticketId,
        created_at: nowIso,
        created_by: actor.uid,
      };

      tx.set(journalRef, journalData);
    }

    const newHistory = [
      ...(ticketData.history || []),
      {
        at: nowIso,
        action: 'CHARGED_AND_CLOSED',
        by: actor.name || actor.uid,
        note: input.note || `청구액: ${charge.totalAmount} 원`,
      },
    ];

    const patch: Partial<ServiceTicket> = {
      charge_total: charge.totalAmount,
      status: 'CLOSED',
      invoice_ref: journalId || ticketData.invoice_ref,
      history: newHistory,
      updated_at: nowIso,
    };

    tx.update(ticketRef, patch);
    updatedTicket = { ...ticketData, ...patch, id: ticketId };
  });

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'UPDATE',
      targetModule: 'SERVICE',
      targetId: ticketId,
      changesAfter: { total: (updatedTicket as any)?.charge_total, invoice_ref: journalId },
    });
  } catch (err) {
    console.error('[AS-1] logWORMEvent failed (non-blocking):', err);
  }

  return updatedTicket!;
}
