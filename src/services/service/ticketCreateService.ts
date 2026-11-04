import { CreateTicketInput, ServiceTicket } from '@/lib/service/types';
import { judgeWarranty, SerialWarrantyData } from '@/lib/service/warrantyJudge';
import { isRecurrenceTicket } from '@/lib/service/recurrence';
import { generateTicketNumber } from './ticketNumber';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function checkSerialWarranty(
  db: any,
  company_code: string,
  serialNo?: string,
  itemId?: string
) {
  if (!serialNo || !serialNo.trim()) {
    return { warranty: 'UNKNOWN' as const, serialData: null };
  }
  const cleanSerial = serialNo.trim();

  // 1. 단일 대장 Companies/{cc}/Serials/{serialNo} 확인
  const directRef = db.collection('Companies').doc(company_code).collection('Serials').doc(cleanSerial);
  const directSnap = await directRef.get();
  if (directSnap.exists) {
    const data = directSnap.data() as SerialWarrantyData;
    return { warranty: judgeWarranty(data), serialData: data };
  }

  // 2. SerialLedger/{itemId}__{serialNo} 복합키 확인 보조
  if (itemId) {
    const compositeKey = `${itemId}__${cleanSerial}`;
    const ledgerRef = db.collection('Companies').doc(company_code).collection('SerialLedger').doc(compositeKey);
    const ledgerSnap = await ledgerRef.get();
    if (ledgerSnap.exists) {
      const data = ledgerSnap.data() as SerialWarrantyData;
      return { warranty: judgeWarranty(data), serialData: data };
    }
  }

  return { warranty: 'UNKNOWN' as const, serialData: null };
}

export async function createServiceTicket(
  db: any,
  company_code: string,
  input: CreateTicketInput,
  actor: { uid: string; name?: string }
): Promise<ServiceTicket> {
  const now = new Date();
  const nowIso = now.toISOString();

  const { warranty } = await checkSerialWarranty(db, company_code, input.serial, input.item_id);

  let is_recurrent = false;
  let recurrent_ref_id: string | undefined;

  if (input.serial && input.serial.trim()) {
    const prevSnap = await db
      .collection('Companies')
      .doc(company_code)
      .collection('ServiceTickets')
      .where('serial', '==', input.serial.trim())
      .get();

    for (const doc of prevSnap.docs) {
      const data = doc.data();
      if (data.created_at && isRecurrenceTicket(nowIso, data.created_at, 90)) {
        is_recurrent = true;
        recurrent_ref_id = doc.id;
        break;
      }
    }
  }

  const ticketNo = await generateTicketNumber(db, company_code, now);
  const ticketRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc();
  const ticketData: ServiceTicket = {
    id: ticketRef.id,
    no: ticketNo,
    client_id: input.client_id,
    client_name: input.client_name,
    item_id: input.item_id,
    item_name: input.item_name,
    serial: input.serial?.trim() || undefined,
    symptom: input.symptom,
    photos: input.photos || [],
    warranty,
    assignee_uid: input.assignee_uid,
    assignee_name: input.assignee_name,
    mode: input.mode || 'CARRY_IN',
    status: input.assignee_uid ? 'ASSIGNED' : 'RECEIVED',
    parts: [],
    labor_minutes: 0,
    labor_rate: 0,
    charge_total: 0,
    history: [
      {
        at: nowIso,
        action: 'CREATED',
        by: actor.name || actor.uid,
        note: input.assignee_uid ? '접수 및 즉시 배정' : '신규 AS 접수',
      },
    ],
    branch_uid: input.branch_uid,
    is_recurrent,
    recurrent_ref_id,
    created_at: nowIso,
    created_by: actor.uid,
  };

  await ticketRef.set(ticketData);

  try {
    await logWORMEvent({
      company_code,
      operator_uid: actor.uid,
      actionType: 'CREATE',
      targetModule: 'SERVICE',
      targetId: ticketRef.id,
      changesAfter: { no: ticketNo, client_id: input.client_id, item_id: input.item_id },
    });
  } catch (err) {
    console.error('[AS-1] logWORMEvent failed (non-blocking):', err);
  }

  return ticketData;
}
