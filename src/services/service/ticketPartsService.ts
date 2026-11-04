import { AddPartsInput, PartUsage, ServiceTicket } from '@/lib/service/types';
import { assertValidTransition } from '@/lib/service/ticketTransitions';
import { createStockTxBuffer, applyStockChangeInTx } from '@/lib/inventory/applyStockChange';
import { logWORMEvent } from '@/lib/audit/wormLogger';

export async function addTicketParts(
  db: any,
  company_code: string,
  ticketId: string,
  input: AddPartsInput,
  actor: { uid: string; name?: string }
): Promise<ServiceTicket> {
  const ticketRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc(ticketId);
  const now = new Date();
  const nowIso = now.toISOString();

  let updatedTicket: ServiceTicket | null = null;
  const issuedParts: PartUsage[] = [];

  await db.runTransaction(async (tx: any) => {
    const ticketSnap = await tx.get(ticketRef);
    if (!ticketSnap.exists) {
      throw new Error('AS 티켓을 찾을 수 없습니다.');
    }
    const ticketData = ticketSnap.data() as ServiceTicket;

    if (ticketData.status === 'ASSIGNED') {
      assertValidTransition('ASSIGNED', 'IN_REPAIR');
    } else if (ticketData.status !== 'IN_REPAIR') {
      throw new Error(`수리 진행 중 상태에서만 부품을 추가할 수 있습니다. (현재: ${ticketData.status})`);
    }

    const stockBuffer = createStockTxBuffer();

    for (const part of input.parts) {
      const partQty = Math.max(1, Math.floor(Number(part.qty) || 1));
      const itemRef = db
        .collection('Companies')
        .doc(company_code)
        .collection('Lists')
        .doc(input.warehouse_id)
        .collection('Items')
        .doc(part.item_id);

      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) {
        throw new Error(`부품 품목(${part.item_id})을 창고에서 찾을 수 없습니다.`);
      }
      const itemData = itemSnap.data();
      const currentQty = Number(itemData.qty) || 0;
      if (currentQty < partQty) {
        throw new Error(`부품(${itemData.item_name || part.item_id})의 재고가 부족합니다. (현재: ${currentQty}, 요청: ${partQty})`);
      }

      const txDocRef = db.collection('Companies').doc(company_code).collection('Inventory_Transactions').doc();

      applyStockChangeInTx(tx, stockBuffer, {
        itemRef,
        item: itemData,
        prevQty: currentQty,
        nextQty: currentQty - partQty,
        qtyDelta: -partQty,
        mode: 'update',
        itemExtra: { qty: currentQty - partQty },
        itRef: txDocRef,
        itDoc: {
          type: 'OUT',
          sub_type: 'AS부품출고',
          qty: partQty,
          item_id: part.item_id,
          item_name: itemData.item_name || part.item_name,
          warehouse_id: input.warehouse_id,
          ref_doc_id: ticketId,
          created_at: nowIso,
          created_by: actor.uid,
        },
      });

      issuedParts.push({
        item_id: part.item_id,
        item_name: itemData.item_name || part.item_name,
        qty: partQty,
        unit_price: Math.max(0, Math.floor(Number(part.unit_price) || 0)),
        issued_tx_id: txDocRef.id,
        warehouse_id: input.warehouse_id,
      });
    }

    const newParts = [...(ticketData.parts || []), ...issuedParts];
    const newHistory = [
      ...(ticketData.history || []),
      {
        at: nowIso,
        action: 'PARTS_ISSUED',
        by: actor.name || actor.uid,
        note: input.note || `${issuedParts.length}개 부품 출고`,
      },
    ];

    const patch: Partial<ServiceTicket> = {
      parts: newParts,
      status: 'IN_REPAIR',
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
      changesAfter: { partsCount: issuedParts.length },
    });
  } catch (err) {
    console.error('[AS-1] logWORMEvent failed (non-blocking):', err);
  }

  return updatedTicket!;
}
