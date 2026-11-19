import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  date,
  krw,
  noInput,
  nul,
  opt,
  text,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 27절: 렌탈 (자산·계약·청구일정·송장연결·보증금)
const rentalAssetCreate = z
  .object({
    asset_no: text(100),
    item_id: uuid(),
    serial_id: nul(uuid()),
  })
  .strict();

const rentalContractCreate = z
  .object({
    contract_no: text(100),
    party_id: uuid(),
    rental_asset_id: uuid(),
    starts_on: date(),
    ends_on: nul(date()),
    billing_cycle: text(50),
    periodic_amount_krw: krw(),
    billing_day: opt(z.number().int().min(1).max(31).nullable()),
  })
  .strict();

const rentalBillingScheduleCreate = z
  .object({
    rental_contract_id: uuid(),
    billing_date: date(),
    amount_krw: krw(),
    idempotency_key: text(200),
  })
  .strict();

export const rentalResources: ResourceDef[] = [
  {
    name: 'rental-assets',
    table: 'rental_asset',
    resourceType: 'rental_asset',
    createSchema: rentalAssetCreate,
    updateSchema: updateOf(rentalAssetCreate, [
      'asset_no',
      'item_id',
      'serial_id',
    ]),
    listColumns: ['asset_no', 'item_id', 'serial_id', 'status', 'created_at'],
    filters: ['item_id', 'status'],
    initialStatus: 'AVAILABLE',
    cancellable: true,
    cancelStatuses: ['AVAILABLE'],
  },
  {
    name: 'rental-contracts',
    table: 'rental_contract',
    resourceType: 'rental_contract',
    createSchema: rentalContractCreate,
    updateSchema: updateOf(rentalContractCreate, [
      'ends_on',
      'billing_cycle',
      'periodic_amount_krw',
      'billing_day',
    ]),
    listColumns: [
      'contract_no',
      'party_id',
      'rental_asset_id',
      'starts_on',
      'ends_on',
      'billing_cycle',
      'periodic_amount_krw',
      'billing_day',
      'status',
      'created_at',
    ],
    filters: ['party_id', 'rental_asset_id', 'billing_day', 'status'],
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['ACTIVE'],
      ACTIVE: ['SUSPENDED'],
      SUSPENDED: ['TERMINATED', 'EXPIRED'],
    },
    editableStatuses: ['DRAFT'],
    cancellable: true,
    cancelStatuses: ['DRAFT'],
  },
  {
    name: 'rental-billing-schedules',
    table: 'rental_billing_schedule',
    resourceType: 'rental_billing_schedule',
    createSchema: rentalBillingScheduleCreate,
    updateSchema: updateOf(rentalBillingScheduleCreate, [
      'billing_date',
      'amount_krw',
      'idempotency_key',
    ]),
    listColumns: [
      'rental_contract_id',
      'billing_date',
      'amount_krw',
      'idempotency_key',
      'status',
      'created_at',
    ],
    filters: ['rental_contract_id', 'status'],
    initialStatus: 'SCHEDULED',
    transitions: {
      SCHEDULED: ['GENERATED'],
      GENERATED: ['PAID', 'VOID'],
    },
    editableStatuses: ['SCHEDULED'],
    cancellable: true,
    cancelStatuses: ['SCHEDULED'],
  },
  {
    // rental_billing_schedule 상태에 PAID가 있어 하위 송장연결행은 readOnly (규칙 ②)
    name: 'rental-invoice-links',
    table: 'rental_invoice_link',
    resourceType: 'rental_invoice_link',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'billing_schedule_id',
      'invoice_type',
      'invoice_id',
      'created_at',
    ],
    filters: ['billing_schedule_id', 'invoice_id'],
    cancellable: false,
  },
  {
    // 보증금 수납·반환은 원장 연결 및 전표 연동 (규칙 ③)
    name: 'rental-deposits',
    table: 'rental_deposit',
    resourceType: 'rental_deposit',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'rental_contract_id',
      'event_type',
      'amount_krw',
      'event_date',
      'journal_entry_id',
      'created_at',
    ],
    filters: ['rental_contract_id', 'event_type'],
    cancellable: false,
  },
];
