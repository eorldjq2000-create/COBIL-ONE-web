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
    readOnly: true, // 출하·수불·전표는 전용 API의 한 트랜잭션에서만 변경한다.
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
      'created_at',
    ],
    filters: ['carrier_id', 'sales_order_id', 'tracking_no', 'status'],
    documentType: 'SHP',
    initialStatus: 'PLANNED',
    transitions: {
      PLANNED: ['INSTRUCTED'],
      INSTRUCTED: ['PICKED'],
      PICKED: ['SHIPPED'],
      SHIPPED: ['DELIVERED'],
    },
    editableStatuses: ['PLANNED'],
    cancellable: true,
    cancelStatuses: [], // 범용 취소 막음 — 출하 취소는 src/server/logistics/w4/shipment.ts 만
  },
  {
    name: 'shipment-lines',
    table: 'shipment_line',
    resourceType: 'shipment_line',
    readOnly: true, // 확정 후 수량 수정·취소로 수불과 잔량이 어긋나는 것을 막는다.
    createSchema: shipmentLineCreate,
    updateSchema: shipmentLineCreate
      .pick({ quantity: true })
      .partial()
      .strict(),
    listColumns: ['shipment_id', 'sales_order_line_id', 'item_id', 'quantity'],
    filters: ['shipment_id', 'item_id'],
    cancellable: true,
    cancelStatuses: [], // 범용 취소 막음 — 출하 취소는 src/server/logistics/w4/shipment.ts 만
  },
  {
    name: 'dispatch-sheets',
    table: 'dispatch_sheet',
    resourceType: 'dispatch_sheet',
    readOnly: true, // 배차 귀속·용량·중복 검사 없는 범용 쓰기는 허용하지 않는다.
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
