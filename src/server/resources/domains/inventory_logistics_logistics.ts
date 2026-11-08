import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, date, ts, num } from './inventory_logistics_zod';

// 도메인 지도 8절 — 물류·배송·운임 (9개 테이블)

const carrierCreate = z.object({ party_id: uuid(), code: txt() }).strict();

const vehicleCreate = z
  .object({ plate_no: txt(), capacity: num(20, 6).nullish() })
  .strict();

const driverCreate = z
  .object({ member_id: uuid().nullish(), name: txt() })
  .strict();

const shipmentCreate = z
  .object({
    carrier_id: uuid().nullish(),
    sales_order_id: uuid().nullish(),
    tracking_no: txt().nullish(),
    shipped_at: ts().nullish(),
    delivered_at: ts().nullish(),
  })
  .strict();

const shipmentLineCreate = z
  .object({
    shipment_id: uuid(),
    sales_order_line_id: uuid().nullish(),
    item_id: uuid(),
    quantity: num(20, 6, 'pos'),
  })
  .strict();

const dispatchCreate = z
  .object({
    vehicle_id: uuid().nullish(),
    driver_id: uuid().nullish(),
    dispatch_date: date(),
  })
  .strict();

export const logisticsResources: ResourceDef[] = [
  {
    name: 'carriers',
    table: 'carrier',
    resourceType: 'carrier',
    createSchema: carrierCreate, // 키(code)·부모 FK(party_id)뿐이라 updateSchema 없음
    listColumns: ['party_id', 'code', 'status'],
    filters: ['party_id', 'code', 'status'],
    cancellable: true,
  },
  {
    name: 'vehicles',
    table: 'vehicle',
    resourceType: 'vehicle',
    createSchema: vehicleCreate,
    updateSchema: vehicleCreate.pick({ capacity: true }).partial().strict(),
    listColumns: ['plate_no', 'capacity', 'status'],
    filters: ['plate_no', 'status'],
    cancellable: true,
  },
  {
    name: 'drivers',
    table: 'driver',
    resourceType: 'driver',
    requireMfa: true,
    hiddenColumns: ['phone_ciphertext'],
    createSchema: driverCreate,
    updateSchema: driverCreate.partial().strict(),
    listColumns: ['member_id', 'name', 'status'],
    filters: ['member_id', 'status'],
    cancellable: true,
  },
  {
    name: 'shipments',
    table: 'shipment',
    resourceType: 'shipment',
    createSchema: shipmentCreate,
    updateSchema: shipmentCreate
      .pick({
        carrier_id: true,
        tracking_no: true,
        shipped_at: true,
        delivered_at: true,
      })
      .partial()
      .strict(),
    listColumns: [
      'document_no',
      'carrier_id',
      'sales_order_id',
      'tracking_no',
      'shipped_at',
      'delivered_at',
      'status',
    ],
    filters: ['carrier_id', 'sales_order_id', 'tracking_no', 'status'],
    documentType: 'SHP',
    initialStatus: 'PLANNED',
    transitions: {
      PLANNED: ['INSTRUCTED'],
      INSTRUCTED: ['PICKED'],
      PICKED: ['SHIPPED'],
      SHIPPED: ['DELIVERED', 'CANCELLED'],
    },
    editableStatuses: ['PLANNED'],
    cancellable: true,
  },
  {
    name: 'shipment-lines',
    table: 'shipment_line',
    resourceType: 'shipment_line',
    createSchema: shipmentLineCreate,
    updateSchema: shipmentLineCreate
      .pick({ quantity: true })
      .partial()
      .strict(),
    listColumns: ['shipment_id', 'sales_order_line_id', 'item_id', 'quantity'],
    filters: ['shipment_id', 'item_id'],
    cancellable: true,
  },
  {
    name: 'dispatch-sheets',
    table: 'dispatch_sheet',
    resourceType: 'dispatch_sheet',
    createSchema: dispatchCreate,
    updateSchema: dispatchCreate.partial().strict(),
    listColumns: [
      'document_no',
      'vehicle_id',
      'driver_id',
      'dispatch_date',
      'status',
    ],
    filters: ['vehicle_id', 'driver_id', 'status', 'dispatch_date'],
    documentType: 'DSP',
    docDateColumn: 'dispatch_date',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['RELEASED'],
      RELEASED: ['CLOSED', 'CANCELLED'],
    },
    editableStatuses: ['DRAFT'],
    cancellable: true,
  },
];
