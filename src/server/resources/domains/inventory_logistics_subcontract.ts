import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, date, krw, num } from './inventory_logistics_zod';

// 도메인 지도 12절 — 외주 (5개 테이블). 하위 4개는 부모 subcontract_order 가
// ISSUED·SETTLED 로 확정되는 하위 행이라 readOnly(범용 장치에 부모 상태 검사가 없다).

const orderCreate = z
  .object({ subcontractor_id: uuid(), order_date: date() })
  .strict();

const lineCreate = z
  .object({
    subcontract_order_id: uuid(),
    item_id: uuid(),
    quantity: num(20, 6, 'pos'),
    unit_price: num(20, 4).optional(),
  })
  .strict();

const issueCreate = z
  .object({
    subcontract_order_id: uuid(),
    stock_movement_id: uuid(),
    issued_quantity: num(20, 6, 'pos'),
  })
  .strict();

const receiptCreate = z
  .object({
    subcontract_order_id: uuid(),
    goods_receipt_id: uuid().nullish(),
    received_quantity: num(20, 6, 'pos'),
    received_on: date(),
  })
  .strict();

const settlementCreate = z
  .object({
    subcontract_order_id: uuid(),
    amount_krw: krw(),
    settled_on: date(),
    journal_entry_id: uuid().nullish(),
  })
  .strict();

export const subcontractResources: ResourceDef[] = [
  {
    name: 'subcontract-orders',
    table: 'subcontract_order',
    resourceType: 'subcontract_order',
    createSchema: orderCreate,
    updateSchema: orderCreate.partial().strict(),
    listColumns: ['document_no', 'subcontractor_id', 'order_date', 'status'],
    filters: ['subcontractor_id', 'status', 'order_date'],
    documentType: 'SCO',
    docDateColumn: 'order_date',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['ISSUED'],
      ISSUED: ['MATERIAL_ISSUED'],
      MATERIAL_ISSUED: ['PARTIALLY_RECEIVED'],
      PARTIALLY_RECEIVED: ['RECEIVED'],
      RECEIVED: ['SETTLED', 'CANCELLED'],
    },
    editableStatuses: ['DRAFT'],
    cancellable: true,
    cancelStatuses: ['DRAFT', 'ISSUED'],
    cancelSetsStatus: true,
  },
  {
    name: 'subcontract-order-lines',
    table: 'subcontract_order_line',
    resourceType: 'subcontract_order_line',
    readOnly: true,
    createSchema: lineCreate,
    listColumns: ['subcontract_order_id', 'item_id', 'quantity', 'unit_price'],
    filters: ['subcontract_order_id', 'item_id'],
    cancellable: false,
  },
  {
    name: 'subcontract-material-issues',
    table: 'subcontract_material_issue',
    resourceType: 'subcontract_material_issue',
    readOnly: true,
    createSchema: issueCreate,
    listColumns: ['subcontract_order_id', 'stock_movement_id', 'issued_quantity'],
    filters: ['subcontract_order_id', 'stock_movement_id'],
    cancellable: false,
  },
  {
    name: 'subcontract-receipts',
    table: 'subcontract_receipt',
    resourceType: 'subcontract_receipt',
    readOnly: true,
    createSchema: receiptCreate,
    listColumns: [
      'subcontract_order_id',
      'goods_receipt_id',
      'received_quantity',
      'received_on',
    ],
    filters: ['subcontract_order_id', 'received_on'],
    cancellable: false,
  },
  {
    name: 'subcontract-settlements',
    table: 'subcontract_settlement',
    resourceType: 'subcontract_settlement',
    readOnly: true,
    createSchema: settlementCreate,
    listColumns: [
      'subcontract_order_id',
      'amount_krw',
      'settled_on',
      'journal_entry_id',
    ],
    filters: ['subcontract_order_id', 'settled_on'],
    cancellable: false,
  },
];
