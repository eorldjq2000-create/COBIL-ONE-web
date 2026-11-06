import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

const StockReceiptSchema = z.object({
  item_id: z.string().uuid(),
  to_location_id: z.string().uuid(),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative().optional().default(0),
  movement_date: z.string().optional(),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'stock_receipt',
  schema: StockReceiptSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, input, idempotencyKey, branchId } = ctx;

    // 품목 유효성 확인
    const itemRes = await client.query(
      `SELECT id, name FROM app.item WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, input.item_id]
    );
    if (itemRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '품목을 찾을 수 없습니다');
    }

    // 입고 위치 유효성 확인
    const locRes = await client.query(
      `SELECT id, warehouse_id FROM app.stock_location WHERE company_id = $1 AND id = $2 AND cancelled_at IS NULL`,
      [companyId, input.to_location_id]
    );
    if (locRes.rows.length === 0) {
      throw new HttpError(404, 'NOT_FOUND', '입고 위치를 찾을 수 없습니다');
    }

    const receiptId = crypto.randomUUID();
    const movementDate = input.movement_date || todayKst();
    const movementNo = await nextDocumentNo(client, 'RCV', null, movementDate);
    const amountKrw = Math.round(input.quantity * input.unit_price);
    const mIdempotencyKey = idempotencyKey || crypto.randomUUID();

    // stock_movement 생성 (status = 'POSTED' 이면 DB 트리거가 stock_balance 를 즉시 갱신)
    const insertRes = await client.query(
      `INSERT INTO app.stock_movement (
        id, company_id, branch_id, movement_no, item_id,
        from_location_id, to_location_id, quantity, unit_price, amount_krw,
        movement_date, movement_type, source_type, source_id, status, idempotency_key
      ) VALUES (
        $1, $2, $3, $4, $5,
        null, $6, $7, $8, $9,
        $10, 'RECEIPT', 'STOCK_RECEIPT', $11, 'POSTED', $12
      ) RETURNING id, movement_no, item_id, to_location_id, quantity, status`,
      [
        receiptId,
        companyId,
        branchId,
        movementNo,
        input.item_id,
        input.to_location_id,
        input.quantity,
        input.unit_price,
        amountKrw,
        movementDate,
        receiptId,
        mIdempotencyKey,
      ]
    );

    return {
      receipt: insertRes.rows[0],
    };
  },
});
