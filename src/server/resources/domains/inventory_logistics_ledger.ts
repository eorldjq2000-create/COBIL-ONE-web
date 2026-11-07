import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, date, krw, num, jsonObj } from './inventory_logistics_zod';

// 도메인 지도 7절 — 수불·잔액·평가·ABC-XYZ (원장·스냅샷 5개 테이블, 전부 readOnly)

const movementCreate = z
  .object({
    movement_no: txt(),
    item_id: uuid(),
    from_location_id: uuid().nullish(),
    to_location_id: uuid().nullish(),
    quantity: num(20, 6, 'pos'),
    unit_price: num(20, 4, 'nonneg').optional(),
    amount_krw: krw(true).optional(),
    movement_date: date(),
    movement_type: txt(),
    source_type: txt(),
    source_id: uuid(),
    correction_of_id: uuid().nullish(),
    idempotency_key: txt(),
    lot_id: uuid().nullish(),
    serial_id: uuid().nullish(),
  })
  .strict();

const allocationCreate = z
  .object({
    stock_movement_id: uuid(),
    lot_id: uuid().nullish(),
    serial_id: uuid().nullish(),
    quantity: num(20, 6, 'pos'),
  })
  .strict();

const balanceCreate = z
  .object({
    item_id: uuid(),
    warehouse_id: uuid().nullish(),
    location_id: uuid(),
    lot_id: uuid().nullish(),
    serial_id: uuid().nullish(),
    on_hand: num(20, 6).optional(),
    reserved: num(20, 6).optional(),
    hold: num(20, 6).optional(),
  })
  .strict();

const valuationCreate = z
  .object({
    stock_movement_id: uuid(),
    item_id: uuid(),
    quantity: num(20, 6),
    unit_cost_krw: num(20, 4),
    total_cost_krw: krw(),
    method: z.enum(['FIFO', 'MOVING_AVERAGE', 'STANDARD']),
    correction_of_id: uuid().nullish(),
  })
  .strict();

const abcXyzCreate = z
  .object({
    analysis_date: date(),
    item_id: uuid(),
    abc_class: z.enum(['A', 'B', 'C']),
    xyz_class: z.enum(['X', 'Y', 'Z']),
    sales_revenue_krw: krw(true).optional(),
    cv_score: num(10, 4).nullish(),
    run_params: jsonObj().optional(),
  })
  .strict();

export const ledgerResources: ResourceDef[] = [
  {
    // 추가 전용 수불부 — 정정은 정정행(correction_of_id)으로만 한다.
    name: 'stock-movements',
    table: 'stock_movement',
    resourceType: 'stock_movement',
    readOnly: true,
    createSchema: movementCreate,
    listColumns: [
      'movement_no',
      'item_id',
      'from_location_id',
      'to_location_id',
      'quantity',
      'movement_date',
      'movement_type',
      'source_type',
    ],
    filters: ['item_id', 'status', 'movement_date'],
    initialStatus: 'PENDING',
    transitions: { PENDING: ['POSTED'] },
    cancellable: false,
  },
  {
    name: 'stock-movement-allocations',
    table: 'stock_movement_allocation',
    resourceType: 'stock_movement_allocation',
    readOnly: true, // 부모 stock_movement 가 POSTED 확정 — 하위 행
    createSchema: allocationCreate,
    listColumns: ['stock_movement_id', 'lot_id', 'serial_id', 'quantity'],
    filters: ['stock_movement_id'],
    cancellable: false,
  },
  {
    name: 'stock-balances',
    table: 'stock_balance',
    resourceType: 'stock_balance',
    readOnly: true, // 수불 게시 트리거가 쓰는 잔액 테이블
    createSchema: balanceCreate,
    listColumns: [
      'item_id',
      'warehouse_id',
      'location_id',
      'lot_id',
      'serial_id',
      'on_hand',
      'reserved',
      'hold',
    ],
    filters: ['item_id', 'warehouse_id', 'location_id', 'on_hand', 'reserved'],
    cancellable: false,
  },
  {
    name: 'inventory-valuation-layers',
    table: 'inventory_valuation_layer',
    resourceType: 'inventory_valuation_layer',
    readOnly: true, // 이동별 원가 층 — 정정행(correction_of_id)으로만 고친다
    createSchema: valuationCreate,
    listColumns: [
      'stock_movement_id',
      'item_id',
      'quantity',
      'unit_cost_krw',
      'total_cost_krw',
      'method',
    ],
    filters: ['stock_movement_id', 'item_id'],
    cancellable: false,
  },
  {
    name: 'abc-xyz-analyses',
    table: 'abc_xyz_analysis',
    resourceType: 'abc_xyz_analysis',
    readOnly: true, // 정기/수시 분석 결과 스냅샷
    createSchema: abcXyzCreate,
    listColumns: [
      'analysis_date',
      'item_id',
      'abc_class',
      'xyz_class',
      'sales_revenue_krw',
      'cv_score',
    ],
    filters: ['item_id', 'analysis_date'],
    cancellable: false,
  },
];
