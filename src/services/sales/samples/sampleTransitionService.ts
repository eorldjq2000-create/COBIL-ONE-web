import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { assertSampleTransition } from '@/lib/sales/samples/transitions';
import { calculateSampleDueDate } from '@/lib/sales/samples/deadline';
import { TransitionSampleInput } from '@/lib/sales/samples/validation';
import { SampleRequest, SampleHistoryEntry } from '@/lib/sales/samples/types';

export async function transitionSampleRequest(
  company_code: string,
  sampleId: string,
  input: TransitionSampleInput,
  actor: { uid: string; name?: string }
): Promise<SampleRequest> {
  const db = getAdminDb();
  const sampleRef = db.collection('Companies').doc(company_code).collection('SampleRequests').doc(sampleId);
  const now = new Date();
  const nowIso = now.toISOString();

  let resultDoc: SampleRequest | null = null;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(sampleRef);
    if (!snap.exists) {
      throw new Error('대상 샘플 요청을 찾을 수 없습니다.');
    }
    const current = snap.data() as SampleRequest;

    assertSampleTransition(current.status, input.to_status);

    const updateFields: Partial<SampleRequest> = {
      status: input.to_status,
      updated_at: nowIso,
      updated_by: actor.uid,
      updated_by_name: actor.name || '담당자',
    };

    if (input.to_status === 'SHIPPED') {
      const shipmentDate = input.shipment_date || toKstDateString(now);
      await assertMonthOpen(db as any, company_code, shipmentDate, tx as any);
      updateFields.shipment_date = shipmentDate;
      updateFields.stock_out_completed = true;
      if (!current.due_date) {
        updateFields.due_date = calculateSampleDueDate(shipmentDate, 14);
      }

      for (const item of current.items || []) {
        const whId = item.warehouse_id || input.warehouse_id || 'default';
        const itemRef = db
          .collection('Companies').doc(company_code)
          .collection('Lists').doc(whId)
          .collection('Items').doc(item.item_id);
        const itemSnap = await tx.get(itemRef);
        if (itemSnap.exists) {
          const itemData = itemSnap.data();
          const curQty = Number(itemData?.qty) || 0;
          if (curQty < item.qty) {
            throw new Error(`품목(${item.item_name}) 재고가 부족합니다. (재고: ${curQty}, 요청: ${item.qty})`);
          }
          tx.update(itemRef, { qty: curQty - item.qty, updated_at: nowIso });
        }
        const txDocRef = db.collection('Companies').doc(company_code).collection('Inventory_Transactions').doc();
        tx.set(txDocRef, {
          type: 'OUT',
          sub_type: 'SAMPLE',
          reason: 'SAMPLE',
          qty: item.qty,
          item_id: item.item_id,
          item_name: item.item_name,
          warehouse_id: whId,
          ref_doc_id: sampleId,
          ref_no: current.sample_no,
          created_at: nowIso,
          created_by: actor.uid,
        });
      }
    } else if (input.to_status === 'RETURNED') {
      updateFields.return_date = input.return_date || toKstDateString(now);
    } else if (input.to_status === 'CLOSED') {
      updateFields.closed_date = toKstDateString(now);
      if (input.result) {
        updateFields.result = input.result;
      }
      if (input.result === 'ACCEPTED' && current.opportunity_id) {
        const oppRef = db.collection('Companies').doc(company_code).collection('SalesOpportunities').doc(current.opportunity_id);
        const oppSnap = await tx.get(oppRef);
        if (oppSnap.exists) {
          const oppData = oppSnap.data();
          if (oppData?.stage === 'LEAD' || oppData?.stage === 'QUALIFIED') {
            tx.update(oppRef, {
              stage: 'PROPOSAL',
              win_probability: 60,
              updated_by: actor.uid,
              updated_by_name: actor.name || '담당자',
              updated_at: nowIso,
            });
          }
        }
      }
    }

    const historyEntry: SampleHistoryEntry = {
      timestamp: nowIso,
      from_status: current.status,
      to_status: input.to_status,
      actor_uid: actor.uid,
      actor_name: actor.name || '담당자',
      action: input.to_status,
      reason: input.reason || '',
      note: input.note || '',
    };

    const newHistory = [...(current.history || []), historyEntry];
    updateFields.history = newHistory;

    tx.update(sampleRef, updateFields);
    resultDoc = { ...current, ...updateFields };
  });

  if (!resultDoc) {
    throw new Error('샘플 상태 전이 처리에 실패했습니다.');
  }
  return resultDoc;
}
