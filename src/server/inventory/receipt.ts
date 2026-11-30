import { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';
import { postStockMovement } from './posting';
import type { StockReceiptInput, StockReceiptResult, ReceiptLineInput } from './types';
import { syncPurchaseOrderReceiptStatus } from './poReceiptStatus';
import { tryCreatePurchaseReceiptJournal } from '@/server/finance/autoFlowJournals';

async function validateReceiptLines(
  client: PoolClient,
  companyId: string,
  poId: string | null | undefined,
  lines: ReceiptLineInput[]
): Promise<void> {
  for (const line of lines) {
    if (line.purchase_order_line_id) {
      const pol = (
        await client.query(
          `SELECT id, purchase_order_id, quantity
           FROM app.purchase_order_line WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR UPDATE`,
          [companyId, line.purchase_order_line_id]
        )
      ).rows[0];
      if (!pol || (poId && pol.purchase_order_id !== poId)) {
        throw new HttpError(400, 'PO_LINE_MISMATCH', '발주서와 일치하지 않는 발주 행입니다');
      }
      const prevRec = (
        await client.query(
          `SELECT COALESCE(SUM(accepted_quantity), 0) as rec
           FROM app.goods_receipt_line WHERE company_id = $1 AND purchase_order_line_id = $2 AND cancelled_at IS NULL`,
          [companyId, line.purchase_order_line_id]
        )
      ).rows[0];
      const remaining = Number(pol.quantity) - Number(prevRec.rec);
      if (line.received_quantity > remaining) {
        throw new HttpError(400, 'EXCEEDS_REMAINING_QTY', '미입고 잔량을 초과했습니다');
      }
    }
    const item = (
      await client.query(
        `SELECT id, tracking_type FROM app.item WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR SHARE`,
        [companyId, line.item_id]
      )
    ).rows[0];
    if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', '품목을 찾을 수 없습니다');
    if (item.tracking_type === 'LOT' && !line.lot_id && !line.lot_no) {
      throw new HttpError(400, 'LOT_REQUIRED', 'LOT 관리가 필수인 품목에 LOT 정보가 누락되었습니다');
    }
    if (item.tracking_type === 'SERIAL' && (line.serial_numbers?.length || 0) !== line.accepted_quantity) {
      throw new HttpError(400, 'SERIAL_COUNT_MISMATCH', '시리얼 개수가 합격 수량과 일치하지 않습니다');
    }
    const loc = (
      await client.query(
        `SELECT id FROM app.stock_location WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
        [companyId, line.location_id]
      )
    ).rows[0];
    if (!loc) throw new HttpError(404, 'LOCATION_NOT_FOUND', '입고 위치를 찾을 수 없습니다');
  }
}

async function resolveLot(client: PoolClient, cid: string, item_id: string, lot_id?: string | null, lot_no?: string | null) {
  if (lot_id) return lot_id;
  if (!lot_no) return null;
  const existing = (await client.query(`SELECT id FROM app.inventory_lot WHERE company_id = $1 AND item_id = $2 AND lot_no = $3`, [cid, item_id, lot_no])).rows[0];
  if (existing) return existing.id;
  const newLotId = crypto.randomUUID();
  await client.query(`INSERT INTO app.inventory_lot (id, company_id, item_id, lot_no, status) VALUES ($1, $2, $3, $4, 'AVAILABLE')`, [newLotId, cid, item_id, lot_no]);
  return newLotId;
}

export async function executeStockReceipt(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  memberId: string,
  input: StockReceiptInput,
  idempotencyKey?: string
): Promise<StockReceiptResult> {
  const mDate = input.movement_date || todayKst();
  if (input.item_id && input.to_location_id && input.quantity) {
    const move = await postStockMovement(client, companyId, branchId, {
      item_id: input.item_id, to_location_id: input.to_location_id, quantity: input.quantity,
      unit_price: input.unit_price || 0, movement_date: mDate, movement_type: 'RECEIPT',
      source_type: 'STOCK_RECEIPT', idempotency_key: idempotencyKey, document_prefix: 'RCV',
    });
    return {
      receipt_id: move.id, document_no: move.movement_no, status: 'POSTED',
      item_id: move.item_id, to_location_id: move.to_location_id || undefined,
      quantity: move.raw_quantity || move.quantity.toFixed(6),
      lines: [{ id: move.id, item_id: move.item_id, location_id: move.to_location_id!, accepted_quantity: move.quantity, rejected_quantity: 0, stock_movement_id: move.id }],
    };
  }

  const lines = input.lines || [];
  if (lines.length === 0) throw new HttpError(400, 'EMPTY_RECEIPT_LINES', '입고 대상 품목 행이 없습니다');

  if (input.purchase_order_id) {
    const po = (await client.query(`SELECT id, status FROM app.purchase_order WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL FOR UPDATE`, [companyId, input.purchase_order_id])).rows[0];
    if (!po) throw new HttpError(404, 'PURCHASE_ORDER_NOT_FOUND', '발주서를 찾을 수 없습니다');
    if (po.status === 'CANCELLED') throw new HttpError(409, 'PURCHASE_ORDER_CANCELLED', '취소된 발주서에는 입고할 수 없습니다');
    if (po.status !== 'ISSUED' && po.status !== 'PARTIALLY_RECEIVED') {
      throw new HttpError(409, 'PURCHASE_ORDER_NOT_RECEIVABLE', '발행된 발주서에만 입고할 수 있습니다(초안·입고 완료 발주는 불가)');
    }
  }

  await validateReceiptLines(client, companyId, input.purchase_order_id, lines);

  const receiptId = crypto.randomUUID();
  const receiptDocNo = await nextDocumentNo(client, 'RCV', null, mDate);
  if (input.purchase_order_id) {
    await client.query(
      `INSERT INTO app.goods_receipt (id, company_id, branch_id, document_no, purchase_order_id, received_on, status) VALUES ($1, $2, $3, $4, $5, $6, 'ACCEPTED')`,
      [receiptId, companyId, branchId, receiptDocNo, input.purchase_order_id, mDate]
    );
  }

  const resultLines: StockReceiptResult['lines'] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const grLineId = crypto.randomUUID();
    const resolvedLotId = await resolveLot(client, companyId, line.item_id, line.lot_id, line.lot_no);

    if (input.purchase_order_id && line.purchase_order_line_id) {
      await client.query(
        `INSERT INTO app.goods_receipt_line (
          id, company_id, branch_id, goods_receipt_id, purchase_order_line_id, item_id,
          received_quantity, accepted_quantity, rejected_quantity, rejection_reason, location_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [grLineId, companyId, branchId, receiptId, line.purchase_order_line_id, line.item_id, line.received_quantity, line.accepted_quantity, line.rejected_quantity, line.rejection_reason || null, line.location_id]
      );
    }

    if (line.serial_numbers && line.serial_numbers.length > 0) {
      for (const sn of line.serial_numbers) {
        await client.query(
          `INSERT INTO app.inventory_serial (id, company_id, branch_id, item_id, serial_no, lot_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'AVAILABLE')
           ON CONFLICT (company_id, item_id, serial_no) DO UPDATE SET status = 'AVAILABLE', lot_id = EXCLUDED.lot_id`,
          [crypto.randomUUID(), companyId, branchId, line.item_id, sn, resolvedLotId]
        );
      }
    }

    let stockMoveId: string | undefined;
    if (line.accepted_quantity > 0) {
      const move = await postStockMovement(client, companyId, branchId, {
        item_id: line.item_id, to_location_id: line.location_id, quantity: line.accepted_quantity,
        unit_price: line.unit_price || 0, movement_date: mDate, movement_type: 'RECEIPT',
        source_type: 'GOODS_RECEIPT', source_id: receiptId, lot_id: resolvedLotId,
        idempotency_key: idempotencyKey ? `${idempotencyKey}-line-${i}` : undefined,
      });
      stockMoveId = move.id;
    }
    resultLines.push({ id: grLineId, item_id: line.item_id, location_id: line.location_id, accepted_quantity: line.accepted_quantity, rejected_quantity: line.rejected_quantity, stock_movement_id: stockMoveId });
  }

  let journalEntry = null;
  if (input.purchase_order_id) {
    await syncPurchaseOrderReceiptStatus(client, companyId, memberId, input.purchase_order_id);
    const poRow = (await client.query<{ supplier_id: string }>(
      `SELECT supplier_id FROM app.purchase_order WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, input.purchase_order_id]
    )).rows[0];
    const supplyAmt = Math.round(lines.reduce((s, l) => s + (l.accepted_quantity > 0 ? l.accepted_quantity * (l.unit_price || 0) : 0), 0));
    if (poRow?.supplier_id && supplyAmt > 0) {
      journalEntry = await tryCreatePurchaseReceiptJournal({
        client, companyId, branchId, memberId, receiptId, receiptDocNo,
        supplierId: poRow.supplier_id, supplyAmount: supplyAmt, taxAmount: Math.floor(supplyAmt * 0.1),
        postingDate: mDate, idempotencyKey,
      });
    }
  }

  return { receipt_id: receiptId, document_no: receiptDocNo, status: 'ACCEPTED', lines: resultLines, ...(journalEntry ? { journal_entry: journalEntry } : {}) };
}
