import type { ResourceDef } from '../types';
import {
  schemas,
  createOnly,
  uuid,
  date,
  ts,
  text,
  int,
  qty,
  krw,
  currency,
} from './sales_purchase_common';

// 도메인 지도 6절: 구매·발주·입고·검수·매입·발주추천
const recommendationQueue: ResourceDef = {
  name: 'purchase-recommendation-queues',
  table: 'purchase_recommendation_queue',
  resourceType: 'purchase_recommendation_queue',
  ...schemas(
    {
      item_id: uuid(),
      recommended_supplier_id: uuid().optional().nullable(),
      recommended_quantity: qty(),
      requirement_date: date(),
      basis_mrp_id: uuid().optional().nullable(),
      reason: text().optional().nullable(),
      purchase_order_id: uuid().optional().nullable(),
    },
    ['item_id', 'basis_mrp_id', 'purchase_order_id']
  ),
  listColumns: [
    'item_id',
    'recommended_supplier_id',
    'recommended_quantity',
    'requirement_date',
    'purchase_order_id',
    'status',
  ],
  filters: ['item_id', 'status', 'requirement_date'],
  initialStatus: 'PENDING',
  transitions: { PENDING: ['APPROVED', 'REJECTED', 'ORDERED'] },
  cancellable: true,
};

const requisition: ResourceDef = {
  name: 'purchase-requisitions',
  table: 'purchase_requisition',
  resourceType: 'purchase_requisition',
  ...schemas(
    {
      request_date: date(),
      title: text(200).optional().nullable(),
      reason: text(1000).optional().nullable(),
      department_id: text().optional().nullable(),
      est_unit_price_krw: krw().optional().nullable(),
      approval_instance_id: uuid().optional().nullable(),
    },
    []
  ),
  listColumns: [
    'document_no',
    'title',
    'reason',
    'request_date',
    'department_id',
    'est_unit_price_krw',
    'approval_instance_id',
    'status',
    'created_at',
  ],
  filters: ['status', 'request_date', 'department_id'],
  documentType: 'PR',
  docDateColumn: 'request_date',
  initialStatus: 'DRAFT',
  transitions: { DRAFT: ['SUBMITTED'], SUBMITTED: ['APPROVED', 'REJECTED'] },
  cancellable: true,
};

// 확정(APPROVED) 상태가 있는 구매요청의 하위 행: 읽기 전용
const requisitionLine: ResourceDef = {
  name: 'purchase-requisition-lines',
  table: 'purchase_requisition_line',
  resourceType: 'purchase_requisition_line',
  readOnly: true,
  ...createOnly({
    requisition_id: uuid(),
    line_no: int(1, 2147483647),
    item_id: uuid(),
    quantity: qty(),
    required_on: date().optional().nullable(),
    est_unit_price_krw: krw().optional().nullable(),
  }),
  listColumns: [
    'requisition_id',
    'line_no',
    'item_id',
    'quantity',
    'est_unit_price_krw',
    'required_on',
    'created_at',
  ],
  filters: ['requisition_id', 'item_id'],
};

const requestForQuote: ResourceDef = {
  name: 'request-for-quotes',
  table: 'request_for_quote',
  resourceType: 'request_for_quote',
  ...schemas(
    { requisition_id: uuid().optional().nullable(), closes_at: ts().optional().nullable() },
    ['requisition_id']
  ),
  listColumns: ['document_no', 'requisition_id', 'closes_at', 'status', 'created_at'],
  filters: ['requisition_id', 'status'],
  documentType: 'RFQ',
  initialStatus: 'DRAFT',
  cancellable: true,
};

const supplierQuote: ResourceDef = {
  name: 'supplier-quotes',
  table: 'supplier_quote',
  resourceType: 'supplier_quote',
  ...schemas(
    {
      rfq_id: uuid(),
      supplier_id: uuid(),
      currency_code: currency(),
      quoted_at: ts(),
    },
    ['rfq_id']
  ),
  listColumns: ['rfq_id', 'supplier_id', 'currency_code', 'quoted_at', 'status'],
  filters: ['rfq_id', 'supplier_id', 'status'],
  initialStatus: 'RECEIVED',
  cancellable: true,
};


export const purchaseBaseResources: ResourceDef[] = [
  recommendationQueue,
  requisition,
  requisitionLine,
  requestForQuote,
  supplierQuote,
];
