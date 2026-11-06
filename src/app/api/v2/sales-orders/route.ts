import { z } from 'zod';
import crypto from 'node:crypto';
import { defineRoute } from '@/server/http/defineRoute';
import { calculateTaxAmount } from '@/server/finance/tax';

const SalesOrderLineSchema = z.object({
  item_id: z.string().uuid(),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
  delivery_due_date: z.string().optional(),
});

const CreateSalesOrderSchema = z.object({
  party_id: z.string().uuid(),
  order_date: z.string().optional(),
  delivery_due_date: z.string().optional(),
  lines: z.array(SalesOrderLineSchema).min(1),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'sales_order',
  schema: CreateSalesOrderSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, input } = ctx;
    const orderId = crypto.randomUUID();
    const documentNo = `SO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const orderDate = input.order_date || new Date().toISOString().split('T')[0];

    let totalSupplyAmount = 0;
    let totalTaxAmount = 0;

    const lineCalculations = [];
    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i];
      const supply = Math.round(line.quantity * line.unit_price);
      const tax = await calculateTaxAmount(client, companyId, supply);
      totalSupplyAmount += supply;
      totalTaxAmount += tax;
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
        totalSupplyAmount,
        totalTaxAmount,
        totalAmount,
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
          line.quantity,
          line.unitPrice,
          line.supplyAmount,
          line.taxAmount,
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
        supply_amount_krw: totalSupplyAmount,
        tax_amount_krw: totalTaxAmount,
        total_amount_krw: totalAmount,
        status: 'DRAFT',
        lines: lineCalculations,
      },
    };
  },
});
