import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { todayKst } from '@/server/time/kstDate';
import { HttpError } from '@/server/http/errors';
import { nextDocumentNo } from '@/server/db/documentNo';

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const itemSchema = z.object({
  item_id: z.string().regex(uuidRegex),
  quantity: z.union([z.string(), z.number()]).transform(String),
  supplier_id: z.string().regex(uuidRegex).optional().nullable(),
  unit_price: z.union([z.string(), z.number()]).optional().default('0').transform(String),
  required_on: z.string().regex(dateRegex).optional().nullable(),
}).strict();

const generatePoSchema = z.object({
  mrp_run_id: z.string().regex(uuidRegex).optional().nullable(),
  order_date: z.string().regex(dateRegex).optional(),
  supplier_id: z.string().regex(uuidRegex).optional().nullable(),
  warehouse_id: z.string().regex(uuidRegex).optional().nullable(),
  materials: z.array(itemSchema).optional().default([]),
}).strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'purchase_order',
  schema: generatePoSchema,
  handler: async (ctx) => {
    const { client, companyId, branchId, memberId, input } = ctx;
    const orderDate = input.order_date ?? todayKst();

    let itemsToProcess = [...input.materials];

    if (itemsToProcess.length === 0 && input.mrp_run_id) {
      const reqRows = await client.query<{ id: string; item_id: string; net_quantity: string }>(
        `SELECT id, item_id, net_quantity::text FROM app.mrp_requirement
         WHERE company_id=$1 AND mrp_run_id=$2 AND proposed_action='PURCHASE'
         AND cancelled_at IS NULL AND net_quantity > 0`,
        [companyId, input.mrp_run_id]
      );
      itemsToProcess = reqRows.rows.map((r) => ({
        item_id: r.item_id,
        quantity: r.net_quantity,
        supplier_id: input.supplier_id ?? null,
        unit_price: '0',
        required_on: null,
      }));
    }

    if (itemsToProcess.length === 0) {
      throw new HttpError(400, 'NO_MATERIALS', '발주할 자재가 없습니다');
    }

    let fallbackSupplierId = input.supplier_id;
    if (!fallbackSupplierId) {
      const partyRes = await client.query<{ id: string }>(
        `SELECT id FROM app.party WHERE company_id=$1 AND party_type IN ('SUPPLIER', 'VENDOR', 'BOTH')
         AND cancelled_at IS NULL LIMIT 1`,
        [companyId]
      );
      fallbackSupplierId = partyRes.rows[0]?.id ?? null;
    }

    const grouped = new Map<string, typeof itemsToProcess>();
    for (const item of itemsToProcess) {
      const sId = item.supplier_id || fallbackSupplierId;
      if (!sId) {
        throw new HttpError(400, 'SUPPLIER_REQUIRED', '거래처 정보가 필요합니다');
      }
      if (!grouped.has(sId)) {
        grouped.set(sId, []);
      }
      grouped.get(sId)!.push(item);
    }

    const createdPoIds: string[] = [];
    const createdPoNumbers: string[] = [];

    for (const [supplierId, groupItems] of grouped.entries()) {
      const docNo = await nextDocumentNo(client, 'PO' as any, null, orderDate);

      let supplyTotal = BigInt(0);
      for (const line of groupItems) {
        const qtyBig = BigInt(Math.round(Number(line.quantity)));
        const priceBig = BigInt(Math.round(Number(line.unit_price || 0)));
        supplyTotal += qtyBig * priceBig;
      }
      const taxTotal = supplyTotal / BigInt(10);
      const grandTotal = supplyTotal + taxTotal;

      const poRes = await client.query<{ id: string; document_no: string }>(
        `INSERT INTO app.purchase_order
         (company_id, branch_id, document_no, supplier_id, order_date,
          warehouse_id, supply_amount_krw, tax_amount_krw, total_amount_krw, status, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, 'ISSUED', $10, $10)
         RETURNING id, document_no`,
        [
          companyId,
          branchId ?? null,
          docNo,
          supplierId,
          orderDate,
          input.warehouse_id ?? null,
          supplyTotal.toString(),
          taxTotal.toString(),
          grandTotal.toString(),
          memberId,
        ]
      );
      const po = poRes.rows[0];
      createdPoIds.push(po.id);
      createdPoNumbers.push(po.document_no);

      let lineNo = 1;
      for (const line of groupItems) {
        const lineSupply = BigInt(Math.round(Number(line.quantity))) * BigInt(Math.round(Number(line.unit_price || 0)));
        const lineTax = lineSupply / BigInt(10);
        await client.query(
          `INSERT INTO app.purchase_order_line
           (company_id, branch_id, purchase_order_id, line_no, item_id,
            quantity, unit_price, supply_amount_krw, tax_amount_krw, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)`,
          [
            companyId,
            branchId ?? null,
            po.id,
            lineNo++,
            line.item_id,
            line.quantity,
            line.unit_price || '0',
            lineSupply.toString(),
            lineTax.toString(),
            memberId,
          ]
        );
      }
    }

    return {
      created_po_count: createdPoIds.length,
      po_ids: createdPoIds,
      po_numbers: createdPoNumbers,
      order_date: orderDate,
    };
  },
});
