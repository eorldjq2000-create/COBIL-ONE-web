import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  date,
  jsonObj,
  noInput,
  nul,
  text,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 26절: 고객 A/S·보증 (보증계약·서비스티켓·방문·부품사용·청구)
const warrantyContractCreate = z
  .object({
    party_id: uuid(),
    item_id: uuid(),
    serial_id: nul(uuid()),
    starts_on: date(),
    ends_on: date(),
    terms_snapshot: jsonObj(),
  })
  .strict();

const serviceTicketCreate = z
  .object({
    ticket_no: text(100),
    party_id: uuid(),
    item_id: nul(uuid()),
    serial_id: nul(uuid()),
    warranty_contract_id: nul(uuid()),
    subject: text(),
    warranty_decision: nul(jsonObj()),
  })
  .strict();

export const customerServiceResources: ResourceDef[] = [
  {
    name: 'warranty-contracts',
    table: 'warranty_contract',
    resourceType: 'warranty_contract',
    hiddenColumns: ['terms_snapshot'],
    createSchema: warrantyContractCreate,
    updateSchema: updateOf(warrantyContractCreate, [
      'serial_id',
      'starts_on',
      'ends_on',
      'terms_snapshot',
    ]),
    listColumns: [
      'party_id',
      'item_id',
      'serial_id',
      'starts_on',
      'ends_on',
      'status',
      'created_at',
    ],
    filters: ['party_id', 'item_id', 'status'],
    initialStatus: 'ACTIVE',
    cancellable: true,
  },
  {
    name: 'service-tickets',
    table: 'service_ticket',
    resourceType: 'service_ticket',
    createSchema: serviceTicketCreate,
    updateSchema: updateOf(serviceTicketCreate, [
      'party_id',
      'item_id',
      'serial_id',
      'warranty_contract_id',
      'subject',
      'warranty_decision',
    ]),
    listColumns: [
      'ticket_no',
      'party_id',
      'item_id',
      'serial_id',
      'subject',
      'status',
      'created_at',
      'warranty_contract_id',
      'updated_at',
    ],
    filters: ['party_id', 'item_id', 'status'],
    initialStatus: 'RECEIVED',
    transitions: {
      RECEIVED: ['TRIAGED'],
      TRIAGED: ['ASSIGNED'],
      ASSIGNED: ['IN_SERVICE'],
      IN_SERVICE: ['COMPLETED'],
      COMPLETED: ['CLOSED', 'CANCELLED'],
    },
    editableStatuses: ['RECEIVED'],
    cancellable: true,
  },
  {
    // service_ticket 상태에 CLOSED가 있어 하위 행은 readOnly (규칙 ②)
    name: 'service-visits',
    table: 'service_visit',
    resourceType: 'service_visit',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'service_ticket_id',
      'technician_id',
      'scheduled_at',
      'started_at',
      'ended_at',
      'result',
      'created_at',
    ],
    filters: ['service_ticket_id', 'technician_id'],
    cancellable: false,
  },
  {
    // service_ticket 상태에 CLOSED가 있고 재고 이동 연결 (규칙 ②·③)
    name: 'service-part-usages',
    table: 'service_part_usage',
    resourceType: 'service_part_usage',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'service_ticket_id',
      'item_id',
      'quantity',
      'stock_movement_id',
      'created_at',
    ],
    filters: ['service_ticket_id', 'item_id'],
    cancellable: false,
  },
  {
    // service_ticket 상태에 CLOSED가 있고 금액·전표 연결 (규칙 ②)
    name: 'service-charges',
    table: 'service_charge',
    resourceType: 'service_charge',
    readOnly: true,
    createSchema: noInput(),
    listColumns: [
      'service_ticket_id',
      'charge_type',
      'amount_krw',
      'tax_amount_krw',
      'journal_entry_id',
      'created_at',
    ],
    filters: ['service_ticket_id', 'charge_type'],
    cancellable: false,
  },
];
