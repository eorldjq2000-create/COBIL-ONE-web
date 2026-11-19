import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, date, num } from './inventory_logistics_zod';

// 도메인 지도 7절 — 재고·창고·LOT·시리얼·실사·예약 (원장 외 7개 테이블)

const warehouseCreate = z
  .object({ code: txt(), name: txt(), warehouse_type: txt().optional() })
  .strict();

const locationCreate = z
  .object({
    warehouse_id: uuid(),
    parent_id: uuid().nullish(),
    code: txt(),
    name: txt(),
    location_type: z.enum([
      'INTERNAL',
      'TRANSIT',
      'QC',
      'SUBCONTRACT',
      'CUSTOMER',
      'SCRAP',
    ]),
  })
  .strict();

const lotCreate = z
  .object({
    item_id: uuid(),
    lot_no: txt(),
    manufactured_on: date().nullish(),
    expires_on: date().nullish(),
  })
  .strict();

const serialCreate = z
  .object({ item_id: uuid(), serial_no: txt(), lot_id: uuid().nullish() })
  .strict();

const reservationCreate = z
  .object({
    item_id: uuid(),
    location_id: uuid(),
    source_type: txt(),
    source_id: uuid(),
    quantity: num(20, 6, 'pos'),
  })
  .strict();

const countCreate = z
  .object({ warehouse_id: uuid(), count_date: date() })
  .strict();

const countLineCreate = z
  .object({
    inventory_count_id: uuid(),
    item_id: uuid(),
    location_id: uuid(),
    lot_id: uuid().nullish(),
    system_quantity: num(20, 6),
    counted_quantity: num(20, 6).nullish(),
  })
  .strict();

export const stockResources: ResourceDef[] = [
  {
    name: 'warehouses',
    table: 'warehouse',
    resourceType: 'warehouse',
    createSchema: warehouseCreate,
    updateSchema: warehouseCreate
      .pick({ name: true, warehouse_type: true })
      .partial()
      .strict(),
    listColumns: ['code', 'name', 'warehouse_type', 'status'],
    filters: ['code', 'status'],
    cancellable: true,
  },
  {
    name: 'stock-locations',
    table: 'stock_location',
    resourceType: 'stock_location',
    createSchema: locationCreate,
    updateSchema: locationCreate
      .pick({ name: true, location_type: true })
      .partial()
      .strict(),
    listColumns: ['warehouse_id', 'parent_id', 'code', 'name', 'location_type'],
    filters: ['warehouse_id', 'code'],
    cancellable: true,
  },
  {
    name: 'inventory-lots',
    table: 'inventory_lot',
    resourceType: 'inventory_lot',
    createSchema: lotCreate,
    updateSchema: lotCreate
      .pick({ manufactured_on: true, expires_on: true })
      .partial()
      .strict(),
    listColumns: ['item_id', 'lot_no', 'manufactured_on', 'expires_on'],
    filters: ['item_id', 'status', 'expires_on'],
    initialStatus: 'AVAILABLE',
    transitions: { AVAILABLE: ['HOLD', 'EXPIRED', 'RECALLED'] },
    editableStatuses: ['AVAILABLE'],
    cancellable: true,
    cancelStatuses: [], // 범용 취소 막음 — 로트 취소는 재고 수량과 어긋난다
  },
  {
    name: 'inventory-serials',
    table: 'inventory_serial',
    resourceType: 'inventory_serial',
    createSchema: serialCreate,
    updateSchema: serialCreate.pick({ lot_id: true }).partial().strict(),
    listColumns: ['item_id', 'serial_no', 'lot_id', 'status'],
    filters: ['item_id', 'lot_id', 'status'],
    cancellable: true,
  },
  {
    name: 'inventory-reservations',
    table: 'inventory_reservation',
    resourceType: 'inventory_reservation',
    createSchema: reservationCreate,
    updateSchema: reservationCreate.pick({ quantity: true }).partial().strict(),
    listColumns: [
      'item_id',
      'location_id',
      'source_type',
      'source_id',
      'quantity',
      'status',
    ],
    filters: ['item_id', 'location_id', 'status'],
    cancellable: true,
  },
  {
    name: 'inventory-counts',
    table: 'inventory_count',
    resourceType: 'inventory_count',
    createSchema: countCreate,
    updateSchema: countCreate.pick({ count_date: true }).partial().strict(),
    listColumns: ['document_no', 'warehouse_id', 'count_date', 'status'],
    filters: ['warehouse_id', 'status', 'count_date'],
    documentType: 'CNT',
    docDateColumn: 'count_date',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['COUNTING'],
      COUNTING: ['APPROVED'],
      APPROVED: ['POSTED'],
    },
    editableStatuses: ['DRAFT'],
    cancellable: true,
    cancelStatuses: ['DRAFT', 'COUNTING', 'APPROVED'],
    cancelSetsStatus: true,
  },
  {
    name: 'inventory-count-lines',
    table: 'inventory_count_line',
    resourceType: 'inventory_count_line',
    readOnly: true, // 부모 inventory_count 가 APPROVED·POSTED 확정 — 하위 행
    createSchema: countLineCreate,
    listColumns: [
      'inventory_count_id',
      'item_id',
      'location_id',
      'lot_id',
      'system_quantity',
      'counted_quantity',
    ],
    filters: ['inventory_count_id'],
    cancellable: false,
  },
];
