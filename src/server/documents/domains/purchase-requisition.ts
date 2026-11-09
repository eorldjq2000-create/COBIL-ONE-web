import { purchaseBaseResources } from '../../resources/domains/sales_purchase_purchase';
import type { DocumentDef } from '../types';

export const purchaseRequisitionResources = purchaseBaseResources.filter((def) =>
  ['purchase-requisitions', 'purchase-requisition-lines'].includes(def.name)
);
const line = purchaseRequisitionResources.find(
  (def) => def.name === 'purchase-requisition-lines'
)!;

export const purchaseRequisitionDocuments: DocumentDef[] = [
  {
    name: 'purchase-requisitions',
    header: 'purchase-requisitions',
    lineTable: 'purchase_requisition_line',
    lineFk: 'requisition_id',
    lineNoColumn: 'line_no',
    lineSchema: line.createSchema
      .omit({ requisition_id: true, line_no: true })
      .strict(),
    editableStatus: 'DRAFT',
    confirmTo: 'SUBMITTED',
    totals: [],
  },
];
