import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { createSalesJournalEntry } from '@/server/finance/createSalesJournalEntry';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

const CreateShipmentSchema = z.object({
  sales_order_id: z.string().uuid(),
  from_location_id: z.string().uuid(),
  carrier_id: z.string().uuid().optional(),
  tracking_no: z.string().optional(),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'shipment',
  schema: CreateShipmentSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, user_id, input, idempotencyKey } = ctx;

    // 1. 주문 조회 및 행 잠금
    const orderRes = await client.query(
      `SELECT * FROM app.sales_order
       WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL
       FOR UPDATE`,
      [companyId, input.sales_order_id]
    );

    if (orderRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '주문을 찾을 수 없습니다');
    }
    const order = orderRes.rows[0];
    if (order.status !== 'APPROVED') {
      throw new HttpError(409, 'CONFLICT', `확정된 주문만 출고할 수 있습니다 (현재: ${order.status})`);
    }

    const linesRes = await client.query(
      `SELECT * FROM app.sales_order_line
       WHERE company_id = $1 AND sales_order_id = $2 AND cancelled_at IS NULL
       ORDER BY line_no ASC`,
      [companyId, input.sales_order_id]
    );
    if (linesRes.rows.length === 0) {
      throw new HttpError(400, 'BAD_REQUEST', '주문 라인이 없습니다');
    }

    // 2. 출고(Shipment) 헤더 생성
    const shipmentId = crypto.randomUUID();
    const today = todayKst();
    const shipmentDocNo = await nextDocumentNo(client, 'SHP', null, today);

    await client.query(
      `INSERT INTO app.shipment (
        id, company_id, branch_id, document_no, carrier_id,
        sales_order_id, tracking_no, shipped_at, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, clock_timestamp(), 'SHIPPED')`,
      [
        shipmentId,
        companyId,
        branchId,
        shipmentDocNo,
        input.carrier_id || null,
        order.id,
        input.tracking_no || null,
      ]
    );

    // 3. 출고 라인 및 출고 수불(POSTED) 생성 (재고 부족 시 DB 트리거가 예외 발생)
    for (const oLine of linesRes.rows) {
      const lineId = crypto.randomUUID();
      await client.query(
        `INSERT INTO app.shipment_line (
          id, company_id, branch_id, shipment_id, sales_order_line_id, item_id, quantity
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [lineId, companyId, branchId, shipmentId, oLine.id, oLine.item_id, oLine.quantity]
      );

      const smId = crypto.randomUUID();
      const movementNo = await nextDocumentNo(client, 'MOV', null, today);
      const smKey = `${idempotencyKey || shipmentId}:sm:${oLine.line_no}`;

      await client.query(
        `INSERT INTO app.stock_movement (
          id, company_id, branch_id, movement_no, item_id,
          from_location_id, to_location_id, quantity, unit_price, amount_krw,
          movement_date, movement_type, source_type, source_id, status, idempotency_key
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, null, $7, $8, $9,
          CURRENT_DATE, 'ISSUE', 'SHIPMENT', $10, 'POSTED', $11
        )`,
        [
          smId,
          companyId,
          branchId,
          movementNo,
          oLine.item_id,
          input.from_location_id,
          oLine.quantity,
          oLine.unit_price,
          oLine.supply_amount_krw,
          shipmentId,
          smKey,
        ]
      );
    }

    // 4. 전표 생성 (DRAFT -> 분개선 추가 -> POSTED)
    const journalEntry = await createSalesJournalEntry({
      client,
      companyId,
      branchId,
      user_id,
      shipmentId,
      shipmentDocNo,
      partyId: order.party_id,
      supplyAmount: Number(order.supply_amount_krw),
      taxAmount: Number(order.tax_amount_krw),
      totalAmount: Number(order.total_amount_krw),
      idempotencyKey,
    });

    // 5. 주문 상태 FULFILLED 로 갱신
    await client.query(
      `UPDATE app.sales_order SET status = 'FULFILLED', updated_at = clock_timestamp()
       WHERE id = $1 AND company_id = $2`,
      [order.id, companyId]
    );

    return {
      shipment: {
        id: shipmentId,
        document_no: shipmentDocNo,
        sales_order_id: order.id,
        status: 'SHIPPED',
      },
      journal_entry: journalEntry,
    };
  },
});
