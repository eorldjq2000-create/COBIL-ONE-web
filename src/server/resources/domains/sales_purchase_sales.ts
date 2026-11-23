import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  schemas,
  uuid,
  date,
  text,
  reqText,
  int,
  krw,
  qty,
  price,
  fxShape,
} from './sales_purchase_common';

// 도메인 지도 5절: 영업·계약·수주·출하·반품·영업목표
const salesTarget: ResourceDef = {
  name: 'sales-targets',
  table: 'sales_target',
  resourceType: 'sales_target',
  ...schemas(
    {
      target_year: int(1900, 9999),
      target_period: reqText(),
      member_id: uuid().optional().nullable(),
      org_unit_id: uuid().optional().nullable(),
      target_amount_krw: krw(),
      achieved_amount_krw: krw().optional(),
    },
    ['target_year', 'target_period', 'member_id', 'org_unit_id']
  ),
  listColumns: [
    'target_year',
    'target_period',
    'member_id',
    'org_unit_id',
    'target_amount_krw',
    'achieved_amount_krw',
  ],
  filters: ['target_year', 'target_period', 'status'],
  initialStatus: 'ACTIVE',
  cancellable: true,
};

const salesQuotation: ResourceDef = {
  name: 'sales-quotations',
  table: 'sales_quotation',
  resourceType: 'sales_quotation',
  ...schemas(
    {
      party_id: uuid(),
      opportunity_id: uuid().optional().nullable(),
      quotation_date: date(),
      valid_until: z.iso.date().optional().nullable(),
      ...fxShape(),
    },
    []
  ),
  listColumns: [
    'document_no',
    'party_id',
    'opportunity_id',
    'quotation_date',
    'valid_until',
    'total_supply_krw',
    'total_tax_krw',
    'total_amount_krw',
    'currency_code',
    'status',
  ],
  filters: ['party_id', 'status', 'quotation_date'],
  documentType: 'SQ',
  docDateColumn: 'quotation_date',
  initialStatus: 'DRAFT',
  transitions: { DRAFT: ['SENT'], SENT: ['ACCEPTED', 'REJECTED', 'EXPIRED'] },
  cancellable: true,
};

const salesQuotationLine: ResourceDef = {
  name: 'sales-quotation-lines',
  table: 'sales_quotation_line',
  resourceType: 'sales_quotation_line',
  ...schemas(
    {
      quotation_id: uuid(),
      line_no: int(1, 2147483647),
      item_id: uuid(),
      quantity: qty(),
      unit_price: price(),
      discount_amount_krw: krw().optional(),
      tax_amount_krw: krw().optional(),
    },
    ['quotation_id', 'line_no']
  ),
  listColumns: [
    'quotation_id',
    'line_no',
    'item_id',
    'quantity',
    'unit_price',
    'discount_amount_krw',
    'tax_amount_krw',
  ],
  filters: ['quotation_id', 'item_id'],
  cancellable: true,
};

const salesContract: ResourceDef = {
  name: 'sales-contracts',
  table: 'sales_contract',
  resourceType: 'sales_contract',
  ...schemas(
    {
      party_id: uuid(),
      quotation_id: uuid().optional().nullable(),
      starts_on: date(),
      ends_on: date().optional().nullable(),
    },
    []
  ),
  listColumns: [
    'document_no',
    'party_id',
    'quotation_id',
    'starts_on',
    'ends_on',
    'status',
  ],
  filters: ['party_id', 'status', 'starts_on'],
  documentType: 'SC',
  docDateColumn: 'starts_on',
  initialStatus: 'DRAFT',
  cancellable: true,
};


export const sampleRequest: ResourceDef = {
  name: 'sample-requests',
  table: 'sample_request',
  resourceType: 'sample_request',
  ...schemas(
    {
      party_id: uuid(),
      item_id: uuid(),
      quantity: qty().refine((value) => /[1-9]/.test(value)),
      requested_on: z.iso.date(),
      memo: text().optional().nullable(),
    },
    ['party_id', 'item_id']
  ),
  listColumns: [
    'document_no',
    'party_id',
    'item_id',
    'quantity',
    'requested_on',
    'status',
    'memo',
    'created_at',
  ],
  filters: ['party_id', 'item_id', 'status', 'requested_on'],
  documentType: 'SR',
  docDateColumn: 'requested_on',
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['REQUESTED'],
    REQUESTED: ['SHIPPED'],
    SHIPPED: ['RETURNED', 'CLOSED'],
    RETURNED: ['CLOSED'],
  },
  cancellable: true,
};

export const salesBaseResources: ResourceDef[] = [
  salesTarget,
  salesQuotation,
  salesQuotationLine,
  salesContract,
  sampleRequest,
];
