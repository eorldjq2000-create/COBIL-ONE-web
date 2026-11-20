import type { ResourceDef } from '../types';
import {
  schemas,
  createOnly,
  uuid,
  date,
  text,
  int,
  krw,
  krwSigned,
  qty,
  price,
  numSigned,
  currency,
  fxRate,
} from './sales_purchase_common';

const purchaseOrder: ResourceDef = {
  name: 'purchase-orders',
  table: 'purchase_order',
  resourceType: 'purchase_order',
  ...schemas(
    {
      supplier_id: uuid(),
      order_date: date(),
      expected_receipt_date: date().optional().nullable(),
      warehouse_id: uuid().optional().nullable(),
      currency_code: currency().optional(),
      exchange_rate: fxRate().optional().nullable(),
      supply_amount_krw: krw().optional(),
      tax_amount_krw: krw().optional(),
      total_amount_krw: krw().optional(),
    },
    ['supply_amount_krw', 'tax_amount_krw', 'total_amount_krw']
  ),
  listColumns: [
    'document_no',
    'supplier_id',
    'order_date',
    'expected_receipt_date',
    'warehouse_id',
    'total_amount_krw',
    'status',
    'created_at',
    'branch_id',
  ],
  filters: ['supplier_id', 'warehouse_id', 'status', 'order_date'],
  documentType: 'PO',
  docDateColumn: 'order_date',
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['ISSUED'],
    ISSUED: ['PARTIALLY_RECEIVED'],
    PARTIALLY_RECEIVED: ['RECEIVED'],
  },
  cancellable: true,
  cancelStatuses: [], // 범용 취소 막음 — 발주 취소는 src/server/purchasing/order.ts cancelOrder 만
};

// 확정(ISSUED) 상태가 있는 발주의 하위 행: 읽기 전용
const purchaseOrderLine: ResourceDef = {
  name: 'purchase-order-lines',
  table: 'purchase_order_line',
  resourceType: 'purchase_order_line',
  readOnly: true,
  ...createOnly({
    purchase_order_id: uuid(),
    line_no: int(1, 2147483647),
    item_id: uuid(),
    quantity: qty(),
    unit_price: price(),
    supply_amount_krw: krw().optional(),
    tax_amount_krw: krw().optional(),
  }),
  listColumns: [
    'purchase_order_id',
    'line_no',
    'item_id',
    'quantity',
    'unit_price',
    'supply_amount_krw',
  ],
  filters: ['purchase_order_id', 'item_id'],
};

const goodsReceipt: ResourceDef = {
  name: 'goods-receipts',
  table: 'goods_receipt',
  resourceType: 'goods_receipt',
  ...schemas({ purchase_order_id: uuid(), received_on: date() }, [
    'purchase_order_id',
  ]),
  listColumns: ['document_no', 'purchase_order_id', 'received_on', 'status'],
  filters: ['purchase_order_id', 'status', 'received_on'],
  documentType: 'GR',
  docDateColumn: 'received_on',
  initialStatus: 'PENDING_QC',
  transitions: { PENDING_QC: ['ACCEPTED', 'REJECTED'] },
  cancellable: true,
  cancelStatuses: ['PENDING_QC', 'REJECTED'],
  cancelSetsStatus: true,
};

const goodsReceiptLine: ResourceDef = {
  name: 'goods-receipt-lines',
  table: 'goods_receipt_line',
  resourceType: 'goods_receipt_line',
  ...schemas(
    {
      goods_receipt_id: uuid(),
      purchase_order_line_id: uuid(),
      item_id: uuid(),
      received_quantity: qty(),
      accepted_quantity: qty().optional(),
      rejected_quantity: qty().optional(),
      rejection_reason: text().optional().nullable(),
      location_id: uuid().optional().nullable(),
    },
    ['goods_receipt_id', 'purchase_order_line_id']
  ),
  listColumns: [
    'goods_receipt_id',
    'purchase_order_line_id',
    'item_id',
    'received_quantity',
    'accepted_quantity',
    'rejected_quantity',
    'location_id',
  ],
  filters: ['goods_receipt_id', 'purchase_order_line_id', 'item_id'],
  cancellable: true,
};

// 발주·입고·송장 3점 대사 결과: 엔진이 기록하는 결과 성격이라 읽기 전용
const purchaseMatch: ResourceDef = {
  name: 'purchase-matches',
  table: 'purchase_match',
  resourceType: 'purchase_match',
  readOnly: true,
  ...createOnly({
    purchase_order_line_id: uuid(),
    goods_receipt_line_id: uuid().optional().nullable(),
    invoice_line_id: uuid().optional().nullable(),
    matched_quantity: numSigned(20, 6),
    matched_amount_krw: krwSigned(),
  }),
  listColumns: [
    'purchase_order_line_id',
    'goods_receipt_line_id',
    'invoice_line_id',
    'matched_quantity',
    'matched_amount_krw',
    'status',
  ],
  filters: ['purchase_order_line_id', 'goods_receipt_line_id', 'status'],
};


export const purchaseOrderResources: ResourceDef[] = [
  purchaseOrder,
  purchaseOrderLine,
  goodsReceipt,
  goodsReceiptLine,
  purchaseMatch,
];
