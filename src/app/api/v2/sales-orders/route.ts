import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { calculateTaxAmount } from '@/server/finance/tax';
import { todayKst } from '@/server/time/kstDate';
import { nextDocumentNo } from '@/server/db/documentNo';

const MAX_BIGINT = BigInt('9223372036854775807');

const QuantitySchema = z.union([z.number(), z.string()]).refine(
  (val) => {
    const n = typeof val === 'number' ? val : Number(val);
    return (
      Number.isSafeInteger(n) &&
      n > 0 &&
      (typeof val === 'number' ? true : /^\d+$/.test(String(val).trim()))
    );
  },
  { message: '수량은 안전정수 범위 내의 양의 정수여야 합니다' }
);

const UnitPriceSchema = z.union([z.number(), z.string()]).refine(
  (val) => {
    const n = typeof val === 'number' ? val : Number(val);
    return (
      Number.isSafeInteger(n) &&
      n >= 0 &&
      (typeof val === 'number' ? true : /^\d+$/.test(String(val).trim()))
    );
  },
  { message: '단가는 안전정수 범위 내의 0 이상 정수여야 합니다' }
);

const SalesOrderLineSchema = z.object({
  item_id: z.string().uuid(),
  quantity: QuantitySchema,
  unit_price: UnitPriceSchema,
  delivery_due_date: z.string().optional(),
});

const CreateSalesOrderSchema = z.object({
  party_id: z.string().uuid(),
  order_date: z.string().optional(),
  delivery_due_date: z.string().optional(),
  lines: z.array(SalesOrderLineSchema).min(1),
});

const toSafeNumberOrString = (val: bigint) =>
  val <= BigInt(Number.MAX_SAFE_INTEGER) && val >= BigInt(-Number.MAX_SAFE_INTEGER)
    ? Number(val)
    : val.toString();

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'sales_order',
  schema: CreateSalesOrderSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, input } = ctx;
    const orderId = crypto.randomUUID();
    const orderDate = input.order_date || todayKst();
    const documentNo = await nextDocumentNo(client, 'SO', null, orderDate);

    let totalSupplyAmount = BigInt(0);
    let totalTaxAmount = BigInt(0);

    const lineCalculations = [];
    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i];
      const qtyBig = BigInt(line.quantity);
      const priceBig = BigInt(line.unit_price);
      const supply = qtyBig * priceBig;
      if (supply > MAX_BIGINT) {
        throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '공급가액이 최대 허용 금액 범위를 초과했습니다');
      }
      const tax = await calculateTaxAmount(client, companyId, supply);
      if (tax > MAX_BIGINT) {
        throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '세액이 최대 허용 금액 범위를 초과했습니다');
      }
      totalSupplyAmount += supply;
      if (totalSupplyAmount > MAX_BIGINT) {
        throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '총 공급가액이 최대 허용 금액 범위를 초과했습니다');
      }
      totalTaxAmount += tax;
      if (totalTaxAmount > MAX_BIGINT || totalSupplyAmount + totalTaxAmount > MAX_BIGINT) {
        throw new HttpError(400, 'AMOUNT_OUT_OF_RANGE', '총 합계 금액이 최대 허용 금액 범위를 초과했습니다');
      }
      lineCalculations.push({
        id: crypto.randomUUID(),
        lineNo: i + 1,
        itemId: line.item_id,
        quantity: line.quantity,
        unitPrice: line.unit_price,
        supplyAmount: supply,
        taxAmount: tax,
        deliveryDueDate: line.delivery_due_date || null,
      });
    }

    const totalAmount = totalSupplyAmount + totalTaxAmount;

    // 헤더 INSERT (DRAFT)
    await client.query(
      `INSERT INTO app.sales_order (
        id, company_id, branch_id, document_no, party_id, order_date,
        delivery_due_date, supply_amount_krw, tax_amount_krw, total_amount_krw, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'DRAFT')`,
      [
        orderId,
        companyId,
        branchId,
        documentNo,
        input.party_id,
        orderDate,
        input.delivery_due_date || null,
        totalSupplyAmount.toString(),
        totalTaxAmount.toString(),
        totalAmount.toString(),
      ]
    );

    // 라인 INSERT
    for (const line of lineCalculations) {
      await client.query(
        `INSERT INTO app.sales_order_line (
          id, company_id, branch_id, sales_order_id, line_no, item_id,
          quantity, unit_price, supply_amount_krw, tax_amount_krw, delivery_due_date
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          line.id,
          companyId,
          branchId,
          orderId,
          line.lineNo,
          line.itemId,
          line.quantity.toString(),
          line.unitPrice.toString(),
          line.supplyAmount.toString(),
          line.taxAmount.toString(),
          line.deliveryDueDate,
        ]
      );
    }

    return {
      order: {
        id: orderId,
        document_no: documentNo,
        party_id: input.party_id,
        order_date: orderDate,
        supply_amount_krw: toSafeNumberOrString(totalSupplyAmount),
        tax_amount_krw: toSafeNumberOrString(totalTaxAmount),
        total_amount_krw: toSafeNumberOrString(totalAmount),
        status: 'DRAFT',
        lines: lineCalculations.map((l) => ({
          ...l,
          quantity: typeof l.quantity === 'number' ? l.quantity : Number(l.quantity),
          unitPrice: typeof l.unitPrice === 'number' ? l.unitPrice : Number(l.unitPrice),
          supplyAmount: toSafeNumberOrString(l.supplyAmount),
          taxAmount: toSafeNumberOrString(l.taxAmount),
        })),
      },
    };
  },
});
