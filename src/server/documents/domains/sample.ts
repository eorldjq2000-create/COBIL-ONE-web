import { purchaseOrderResources } from '../../resources/domains/sales_purchase_purchase_orders';
import type { DocumentDef } from '../types';

// 기존 자원 정의를 재사용하여 머리글과 행의 입력 계약이 갈라지지 않게 한다.
export const sampleResources = purchaseOrderResources.filter((def) =>
  ['purchase-orders', 'purchase-order-lines'].includes(def.name)
);
const line = sampleResources.find((def) => def.name === 'purchase-order-lines')!;

export const sampleDocuments: DocumentDef[] = [{
  name: 'purchase-orders',
  header: 'purchase-orders',
  lineTable: 'purchase_order_line',
  lineFk: 'purchase_order_id',
  lineNoColumn: 'line_no',
  lineSchema: line.createSchema.omit({ purchase_order_id: true, line_no: true }).strict(),
  editableStatus: 'DRAFT',
  confirmTo: 'ISSUED',
  totals: [
    { headerColumn: 'supply_amount_krw', lineExpr: 'sum', lineColumn: 'supply_amount_krw' },
    { headerColumn: 'tax_amount_krw', lineExpr: 'sum', lineColumn: 'tax_amount_krw' },
  ],
}];
