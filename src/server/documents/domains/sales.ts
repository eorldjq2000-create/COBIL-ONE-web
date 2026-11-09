import { salesBaseResources } from '../../resources/domains/sales_purchase_sales';
import type { DocumentDef } from '../types';

export const salesResources = salesBaseResources.filter((def) =>
  ['sales-quotations', 'sales-quotation-lines'].includes(def.name)
);

const line = salesResources.find((def) => def.name === 'sales-quotation-lines')!;

export const salesDocuments: DocumentDef[] = [
  {
    name: 'sales-quotations',
    header: 'sales-quotations',
    lineTable: 'sales_quotation_line',
    lineFk: 'quotation_id',
    lineNoColumn: 'line_no',
    lineSchema: line.createSchema.omit({ quotation_id: true, line_no: true }).strict(),
    editableStatus: 'DRAFT',
    confirmTo: 'SENT',
    totals: [
      { headerColumn: 'total_supply_krw', lineExpr: 'sum', lineColumn: 'discount_amount_krw' },
    ],
  },
];
