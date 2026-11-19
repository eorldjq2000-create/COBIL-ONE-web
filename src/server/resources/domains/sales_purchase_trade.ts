import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  schemas,
  createOnly,
  uuid,
  date,
  text,
  reqText,
  krw,
  num,
  json,
  currency,
} from './sales_purchase_common';

// 도메인 지도 19절: 무역 수입·수출
// source_hash(bytea)는 createSchema 에서 제외하고 응답에서도 숨긴다.
const tradeDocument: ResourceDef = {
  name: 'trade-documents',
  table: 'trade_document',
  resourceType: 'trade_document',
  hiddenColumns: ['source_hash', 'extracted_fields'],
  ...schemas(
    {
      trade_type: z.enum(['IMPORT', 'EXPORT']),
      document_type: reqText(),
      file_object_id: uuid().optional().nullable(),
      extracted_fields: json().optional().nullable(),
    },
    ['trade_type']
  ),
  listColumns: [
    'document_no',
    'trade_type',
    'document_type',
    'file_object_id',
    'status',
    'created_at',
  ],
  filters: ['trade_type', 'document_type', 'status'],
  documentType: 'TD',
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['UPLOADED'],
    UPLOADED: ['EXTRACTED'],
    EXTRACTED: ['CONFIRMED', 'VOID'],
  },
  cancellable: true,
};

const letterOfCredit: ResourceDef = {
  name: 'letter-of-credits',
  table: 'letter_of_credit',
  resourceType: 'letter_of_credit',
  ...schemas(
    {
      lc_no: reqText(),
      party_id: uuid(),
      currency_code: currency(),
      amount: num(20, 4),
      expires_on: date().optional().nullable(),
    },
    ['lc_no']
  ),
  listColumns: [
    'lc_no',
    'party_id',
    'currency_code',
    'amount',
    'expires_on',
    'status',
  ],
  filters: ['lc_no', 'party_id', 'status', 'expires_on'],
  initialStatus: 'OPEN',
  cancellable: true,
};

const importShipment: ResourceDef = {
  name: 'import-shipments',
  table: 'import_shipment',
  resourceType: 'import_shipment',
  ...schemas(
    {
      supplier_id: uuid(),
      incoterm: text().optional().nullable(),
      vessel_or_flight: text().optional().nullable(),
      shipped_on: date().optional().nullable(),
      arrived_on: date().optional().nullable(),
    },
    []
  ),
  listColumns: [
    'document_no',
    'supplier_id',
    'incoterm',
    'vessel_or_flight',
    'shipped_on',
    'arrived_on',
    'status',
  ],
  filters: ['supplier_id', 'status', 'shipped_on'],
  documentType: 'IMS',
  initialStatus: 'PLANNED',
  transitions: {
    PLANNED: ['SHIPPED'],
    SHIPPED: ['CUSTOMS_CLEARED'],
    CUSTOMS_CLEARED: ['RECEIVED'],
    RECEIVED: ['SETTLED'],
  },
  cancellable: true,
  cancelStatuses: ['PLANNED', 'SHIPPED'],
  cancelSetsStatus: true,
};

const customsDeclaration: ResourceDef = {
  name: 'customs-declarations',
  table: 'customs_declaration',
  resourceType: 'customs_declaration',
  ...schemas(
    {
      import_shipment_id: uuid(),
      declaration_no: reqText(),
      declared_on: date(),
      hs_code: text().optional().nullable(),
      customs_amount_krw: krw().optional(),
    },
    ['import_shipment_id', 'declaration_no']
  ),
  listColumns: [
    'import_shipment_id',
    'declaration_no',
    'declared_on',
    'hs_code',
    'customs_amount_krw',
  ],
  filters: ['import_shipment_id', 'declaration_no', 'declared_on'],
  cancellable: true,
};

const landedCost: ResourceDef = {
  name: 'landed-costs',
  table: 'landed_cost',
  resourceType: 'landed_cost',
  ...schemas(
    {
      import_shipment_id: uuid(),
      cost_type: reqText(),
      amount_krw: krw(),
      allocation_method: reqText(),
    },
    ['import_shipment_id', 'amount_krw']
  ),
  listColumns: [
    'import_shipment_id',
    'cost_type',
    'amount_krw',
    'allocation_method',
    'created_at',
  ],
  filters: ['import_shipment_id', 'cost_type'],
  cancellable: true,
};

// 배부 결과 행(합계는 계산 엔진이 보장): 읽기 전용
const landedCostAllocation: ResourceDef = {
  name: 'landed-cost-allocations',
  table: 'landed_cost_allocation',
  resourceType: 'landed_cost_allocation',
  readOnly: true,
  ...createOnly({
    landed_cost_id: uuid(),
    goods_receipt_line_id: uuid(),
    allocated_amount_krw: krw(),
  }),
  listColumns: [
    'landed_cost_id',
    'goods_receipt_line_id',
    'allocated_amount_krw',
    'created_at',
  ],
  filters: ['landed_cost_id', 'goods_receipt_line_id'],
};

export const tradeResources: ResourceDef[] = [
  tradeDocument,
  letterOfCredit,
  importShipment,
  customsDeclaration,
  landedCost,
  landedCostAllocation,
];
