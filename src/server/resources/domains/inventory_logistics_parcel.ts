import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, date, krw, int4 } from './inventory_logistics_zod';

// 도메인 지도 8절: 운임·택배 계약·택배 오류 자원 3개.

const freightCreate = z
  .object({ shipment_id: uuid(), amount_krw: krw(true), cost_type: txt() })
  .strict();

const contractCreate = z
  .object({
    carrier_id: uuid(),
    contract_code: txt(),
    starts_on: date(),
    ends_on: date().nullish(),
  })
  .strict();

const issueCreate = z
  .object({
    shipment_id: uuid().nullish(),
    external_key: txt().nullish(),
    issue_type: txt(),
    attempt_count: int4().optional(),
  })
  .strict();

export const parcelResources: ResourceDef[] = [
  {
    name: 'freight-costs',
    table: 'freight_cost',
    resourceType: 'freight_cost',
    createSchema: freightCreate, // 금액 변경·취소를 우회하지 않고 F 조정행 계약으로 정정한다.
    updateSchema: freightCreate.pick({ cost_type: true }).partial().strict(),
    listColumns: ['shipment_id', 'amount_krw', 'cost_type', 'status'],
    filters: ['shipment_id', 'status'],
    editableStatuses: ['ESTIMATED'],
    cancellable: false, // 확정 운임을 범용 취소로 숨기지 않는다. 정정은 F 조정행 계약으로만 한다.
  },
  {
    name: 'parcel-contracts',
    table: 'parcel_contract',
    resourceType: 'parcel_contract',
    createSchema: contractCreate,
    updateSchema: contractCreate
      .pick({ starts_on: true, ends_on: true })
      .partial()
      .strict(),
    listColumns: ['carrier_id', 'contract_code', 'starts_on', 'ends_on', 'status'],
    filters: ['carrier_id', 'contract_code', 'status'],
    cancellable: true,
  },
  {
    name: 'parcel-issues',
    table: 'parcel_issue',
    resourceType: 'parcel_issue',
    readOnly: true, // 상태·재시도 횟수는 outbox 실행기만 변경한다.
    createSchema: issueCreate,
    updateSchema: issueCreate
      .pick({ issue_type: true, attempt_count: true })
      .partial()
      .strict(),
    listColumns: [
      'shipment_id',
      'external_key',
      'issue_type',
      'attempt_count',
      'status',
    ],
    filters: ['shipment_id', 'external_key', 'issue_type', 'status'],
    initialStatus: 'OPEN',
    transitions: { OPEN: ['RETRYING'], RETRYING: ['RESOLVED', 'FAILED'] },
    editableStatuses: ['OPEN'],
    cancellable: true,
  },
];
