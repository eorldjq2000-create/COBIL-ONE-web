import type { ResourceDef } from '../types';
import {
  schemas,
  createOnly,
  uuid,
  date,
  text,
  reqText,
  int,
  krw,
  qty,
  num,
  json,
  fxShape,
} from './sales_purchase_common';

const salesOrder: ResourceDef = {
  name: 'sales-orders',
  table: 'sales_order',
  resourceType: 'sales_order',
  ...schemas(
    {
      party_id: uuid(),
      contract_id: uuid().optional().nullable(),
      order_date: date(),
      delivery_due_date: date().optional().nullable(),
      shipping_address: json().optional(),
      recipient_name: text().optional().nullable(),
      ...fxShape(),
      supply_amount_krw: krw().optional(),
      tax_amount_krw: krw().optional(),
      total_amount_krw: krw().optional(),
    },
    ['supply_amount_krw', 'tax_amount_krw', 'total_amount_krw']
  ),
  listColumns: [
    'document_no',
    'party_id',
    'order_date',
    'delivery_due_date',
    'currency_code',
    'total_amount_krw',
    'status',
    'created_at',
  ],
  filters: ['party_id', 'contract_id', 'status', 'order_date'],
  documentType: 'SO',
  docDateColumn: 'order_date',
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['APPROVED'],
    APPROVED: ['PARTIALLY_FULFILLED'],
    PARTIALLY_FULFILLED: ['FULFILLED'],
  },
  cancellable: true,
  cancelStatuses: ['DRAFT'],
  cancelSetsStatus: true,
};

// 확정(APPROVED) 상태가 있는 수주의 하위 행: 부모 상태 검사가 없어 읽기 전용
const salesOrderLine: ResourceDef = {
  name: 'sales-order-lines',
  table: 'sales_order_line',
  resourceType: 'sales_order_line',
  readOnly: true,
  ...createOnly({
    sales_order_id: uuid(),
    line_no: int(1, 2147483647),
    item_id: uuid(),
    quantity: num(28, 6),
    unit_price: num(28, 4),
    supply_amount_krw: krw().optional(),
    tax_code: text().optional().nullable(),
    tax_rate: num(9, 6).optional().nullable(),
    tax_amount_krw: krw().optional(),
    delivery_due_date: date().optional().nullable(),
  }),
  listColumns: [
    'sales_order_id',
    'line_no',
    'item_id',
    'quantity',
    'unit_price',
    'supply_amount_krw',
    'delivery_due_date',
  ],
  filters: ['sales_order_id', 'item_id'],
};

// 출하 연결행(출하가 만든 연결, 수주행에 종속): 읽기 전용
const salesFulfillmentLink: ResourceDef = {
  name: 'sales-fulfillment-links',
  table: 'sales_fulfillment_link',
  resourceType: 'sales_fulfillment_link',
  readOnly: true,
  ...createOnly({
    sales_order_line_id: uuid(),
    source_type: reqText(),
    source_id: uuid(),
    fulfilled_quantity: qty(),
  }),
  listColumns: [
    'sales_order_line_id',
    'source_type',
    'source_id',
    'fulfilled_quantity',
    'created_at',
  ],
  filters: ['sales_order_line_id', 'source_type', 'source_id'],
};

const salesReturn: ResourceDef = {
  name: 'sales-returns',
  table: 'sales_return',
  resourceType: 'sales_return',
  ...schemas({ sales_order_id: uuid(), requested_on: date() }, [
    'sales_order_id',
  ]),
  listColumns: ['document_no', 'sales_order_id', 'requested_on', 'status', 'created_at'],
  filters: ['sales_order_id', 'status', 'requested_on'],
  documentType: 'SR',
  docDateColumn: 'requested_on',
  initialStatus: 'REQUESTED',
  transitions: {
    REQUESTED: ['APPROVED'],
    APPROVED: ['RECEIVED'],
    RECEIVED: ['REFUNDED', 'CLOSED'],
  },
  cancellable: true,
  cancelStatuses: ['REQUESTED', 'APPROVED'],
  cancelSetsStatus: true,
};

// 확정(APPROVED·CLOSED) 상태가 있는 반품의 하위 행: 읽기 전용
const salesReturnLine: ResourceDef = {
  name: 'sales-return-lines',
  table: 'sales_return_line',
  resourceType: 'sales_return_line',
  readOnly: true,
  ...createOnly({
    sales_return_id: uuid(),
    sales_order_line_id: uuid(),
    quantity: qty(),
    reason: reqText(),
  }),
  listColumns: [
    'sales_return_id',
    'sales_order_line_id',
    'quantity',
    'reason',
    'created_at',
  ],
  filters: ['sales_return_id', 'sales_order_line_id'],
};


export const salesOrderResources: ResourceDef[] = [
  salesOrder,
  salesOrderLine,
  salesFulfillmentLink,
  salesReturn,
  salesReturnLine,
];
