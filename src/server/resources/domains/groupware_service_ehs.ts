import { z } from 'zod';
import type { ResourceDef } from '../types';
import {
  date,
  int32,
  jsonObj,
  nul,
  text,
  ts,
  updateOf,
  uuid,
} from './groupware_service_fields';

// 도메인 지도 28절: 환경안전(EHS) (사고·위험성·점검·검토·시정조치)
const ehsIncidentCreate = z
  .object({
    incident_no: text(100),
    equipment_id: nul(uuid()),
    occurred_at: ts(),
    severity: text(50),
    description: text(),
  })
  .strict();

const ehsRiskCreate = z
  .object({
    risk_no: text(100),
    hazard: text(),
    likelihood: int32(),
    impact: int32(),
  })
  .strict();

const ehsInspectionCreate = z
  .object({
    inspection_no: text(100),
    inspected_on: date(),
    equipment_id: nul(uuid()),
    result: jsonObj(),
  })
  .strict();

const ehsReviewCreate = z
  .object({
    source_type: text(50),
    source_id: uuid(),
    reviewed_at: nul(ts()),
    conclusion: nul(text()),
  })
  .strict();

const ehsActionCreate = z
  .object({
    source_type: text(50),
    source_id: uuid(),
    assignee_id: nul(uuid()),
    due_date: nul(date()),
    action: text(),
  })
  .strict();

export const ehsResources: ResourceDef[] = [
  {
    name: 'ehs-incidents',
    table: 'ehs_incident',
    resourceType: 'ehs_incident',
    createSchema: ehsIncidentCreate,
    updateSchema: updateOf(ehsIncidentCreate, [
      'equipment_id',
      'occurred_at',
      'severity',
      'description',
    ]),
    listColumns: [
      'incident_no',
      'equipment_id',
      'occurred_at',
      'severity',
      'status',
      'created_at',
    ],
    filters: ['equipment_id', 'severity', 'status'],
    initialStatus: 'REPORTED',
    transitions: {
      REPORTED: ['INVESTIGATING'],
      INVESTIGATING: ['ACTION_REQUIRED'],
      ACTION_REQUIRED: ['CLOSED'],
    },
    editableStatuses: ['REPORTED'],
    cancellable: true,
  },
  {
    name: 'ehs-risks',
    table: 'ehs_risk',
    resourceType: 'ehs_risk',
    createSchema: ehsRiskCreate,
    updateSchema: updateOf(ehsRiskCreate, ['hazard', 'likelihood', 'impact']),
    listColumns: [
      'risk_no',
      'hazard',
      'likelihood',
      'impact',
      'status',
      'created_at',
    ],
    filters: ['status'],
    initialStatus: 'IDENTIFIED',
    transitions: {
      IDENTIFIED: ['ASSESSED'],
      ASSESSED: ['MITIGATING'],
      MITIGATING: ['ACCEPTED', 'CLOSED'],
    },
    editableStatuses: ['IDENTIFIED'],
    cancellable: true,
  },
  {
    name: 'ehs-inspections',
    table: 'ehs_inspection',
    resourceType: 'ehs_inspection',
    createSchema: ehsInspectionCreate,
    updateSchema: updateOf(ehsInspectionCreate, [
      'inspected_on',
      'equipment_id',
      'result',
    ]),
    listColumns: [
      'inspection_no',
      'inspected_on',
      'equipment_id',
      'status',
      'created_at',
      'result',
    ],
    filters: ['equipment_id', 'status', 'inspected_on'],
    initialStatus: 'OPEN',
    cancellable: true,
  },
  {
    name: 'ehs-reviews',
    table: 'ehs_review',
    resourceType: 'ehs_review',
    createSchema: ehsReviewCreate,
    updateSchema: updateOf(ehsReviewCreate, ['reviewed_at', 'conclusion']),
    listColumns: [
      'source_type',
      'source_id',
      'reviewed_at',
      'conclusion',
      'status',
      'created_at',
    ],
    filters: ['source_type', 'source_id', 'status'],
    initialStatus: 'PENDING',
    cancellable: true,
  },
  {
    name: 'ehs-actions',
    table: 'ehs_action',
    resourceType: 'ehs_action',
    createSchema: ehsActionCreate,
    updateSchema: updateOf(ehsActionCreate, [
      'assignee_id',
      'due_date',
      'action',
    ]),
    listColumns: [
      'source_type',
      'source_id',
      'assignee_id',
      'due_date',
      'action',
      'status',
      'created_at',
    ],
    filters: ['source_type', 'source_id', 'status', 'due_date'],
    initialStatus: 'OPEN',
    cancellable: true,
  },
];
