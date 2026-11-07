import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, txt, ts, opt, nul, upd, krw, pct } from './master2_zod';

const leadCreate = z
  .object({
    lead_no: txt(),
    name: txt(),
    normalized_email: nul(txt(320).toLowerCase()),
    source: nul(txt()),
    converted_party_id: nul(uuid()),
    idempotency_key: nul(txt()),
  })
  .strict();

const activityCreate = z
  .object({
    lead_id: nul(uuid()),
    opportunity_id: nul(uuid()),
    activity_type: txt(),
    occurred_at: ts(),
    summary: txt(),
  })
  .strict();

const opportunityCreate = z
  .object({
    opportunity_no: txt(),
    lead_id: nul(uuid()),
    party_id: nul(uuid()),
    stage: txt(),
    probability: opt(pct()),
    expected_amount_krw: opt(krw()),
  })
  .strict();

const stageHistoryCreate = z
  .object({
    opportunity_id: uuid(),
    from_stage: nul(txt()),
    to_stage: txt(),
    probability: pct(),
    changed_at: opt(ts()),
  })
  .strict();

export const master2CrmResources: ResourceDef[] = [
  {
    name: 'crm-leads',
    table: 'crm_lead',
    resourceType: 'crm_lead',
    hiddenColumns: ['normalized_email'],
    createSchema: leadCreate,
    updateSchema: upd(leadCreate, 'lead_no', 'converted_party_id', 'idempotency_key'),
    listColumns: ['lead_no', 'name', 'source', 'status', 'converted_party_id', 'created_at'],
    filters: ['lead_no', 'status'],
    initialStatus: 'NEW',
    transitions: { NEW: ['QUALIFIED'], QUALIFIED: ['CONVERTED', 'LOST'] },
    editableStatuses: ['NEW'],
    cancellable: true,
  },
  {
    name: 'crm-activities',
    table: 'crm_activity',
    resourceType: 'crm_activity',
    createSchema: activityCreate,
    updateSchema: upd(activityCreate, 'lead_id', 'opportunity_id'),
    listColumns: ['lead_id', 'opportunity_id', 'activity_type', 'occurred_at', 'summary', 'created_at'],
    filters: ['lead_id', 'opportunity_id'],
    cancellable: true,
  },
  {
    name: 'crm-opportunities',
    table: 'crm_opportunity',
    resourceType: 'crm_opportunity',
    createSchema: opportunityCreate,
    updateSchema: upd(opportunityCreate, 'opportunity_no', 'lead_id'),
    listColumns: [
      'opportunity_no',
      'lead_id',
      'party_id',
      'stage',
      'probability',
      'expected_amount_krw',
      'status',
      'created_at',
    ],
    filters: ['opportunity_no', 'lead_id', 'party_id', 'status'],
    initialStatus: 'OPEN',
    transitions: { OPEN: ['WON', 'LOST', 'CANCELLED'] },
    editableStatuses: ['OPEN'],
    cancellable: true,
  },
  {
    // 단계 이력은 추가 전용 — 범용 쓰기 차단
    name: 'crm-stage-histories',
    table: 'crm_stage_history',
    resourceType: 'crm_stage_history',
    readOnly: true,
    createSchema: stageHistoryCreate,
    listColumns: ['opportunity_id', 'from_stage', 'to_stage', 'probability', 'changed_at', 'created_at'],
    filters: ['opportunity_id'],
    cancellable: false,
  },
];
