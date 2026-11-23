import { z } from 'zod';
import type { ResourceDef } from '../types';
import { date, decimal, integer, json, requiredText, text, uuid } from './quality_finance_values';

const spec = z.object({
  item_id: uuid,
  revision: requiredText,
  valid_from: date,
  valid_to: date.nullable().optional(),
  sampling_plan: json,
}).strict();

const specItem = z.object({
  quality_spec_id: uuid,
  sequence_no: integer,
  characteristic: requiredText,
  lower_limit: decimal(20, 6).nullable().optional(),
  upper_limit: decimal(20, 6).nullable().optional(),
}).strict();

const ncr = z.object({
  inspection_id: uuid.nullable().optional(),
  lot_id: uuid.nullable().optional(),
  description: requiredText,
}).strict();

const capa = z.object({
  nonconformance_id: uuid.nullable().optional(),
  root_cause: text.nullable().optional(),
  action_plan: text.nullable().optional(),
}).strict();

export const qualityResources: ResourceDef[] = [
  {
    name: 'quality-specs',
    table: 'quality_spec',
    resourceType: 'quality_spec',
    createSchema: spec,
    updateSchema: spec.omit({ item_id: true, revision: true }).partial().strict(),
    listColumns: ['item_id', 'revision', 'valid_from', 'valid_to', 'status', 'created_at'],
    filters: ['item_id', 'status', 'valid_from'],
    initialStatus: 'DRAFT',
    editableStatuses: ['DRAFT'],
    cancellable: true,
  },
  {
    name: 'quality-spec-items',
    table: 'quality_spec_item',
    resourceType: 'quality_spec_item',
    createSchema: specItem,
    updateSchema: specItem.omit({ quality_spec_id: true, sequence_no: true }).partial().strict(),
    listColumns: ['quality_spec_id', 'sequence_no', 'characteristic', 'lower_limit', 'upper_limit', 'created_at'],
    filters: ['quality_spec_id'],
    cancellable: true,
  },
  {
    name: 'quality-inspections',
    table: 'quality_inspection',
    resourceType: 'quality_inspection',
    createSchema: z.object({
      quality_spec_id: uuid,
      source_type: requiredText,
      source_id: uuid,
      lot_id: uuid.nullable().optional(),
    }).strict(),
    updateSchema: z.object({
      lot_id: uuid.nullable().optional(),
    }).strict(),
    listColumns: ['document_no', 'quality_spec_id', 'source_type', 'source_id', 'lot_id', 'status', 'created_at', 'defect_count', 'notes'],
    filters: ['quality_spec_id', 'source_id', 'lot_id', 'status', 'created_at'],
    documentType: 'QI',
    docDateColumn: 'created_at',
    initialStatus: 'PLANNED',
    transitions: { PLANNED: ['IN_PROGRESS'], IN_PROGRESS: ['PASSED', 'FAILED', 'CONCESSION'], FAILED: ['CONCESSION'] },
    afterTransition: async (ctx, row, _from, to) => {
      if (to === 'CONCESSION' && row.lot_id) {
        await ctx.client.query(
          `UPDATE app.quality_hold
           SET released_at = clock_timestamp(), released_by = $3, updated_by = $3
           WHERE company_id = $1 AND lot_id = $2 AND released_at IS NULL AND cancelled_at IS NULL`,
          [ctx.companyId, row.lot_id, ctx.memberId]
        );
      }
    },
    editableStatuses: ['PLANNED'],
    cancellable: true,
    cancelStatuses: ['PLANNED', 'IN_PROGRESS'],
    cancelSetsStatus: true,
  },
  {
    name: 'quality-results',
    table: 'quality_result',
    resourceType: 'quality_result',
    readOnly: true,
    createSchema: z.object({
      inspection_id: uuid,
      spec_item_id: uuid,
      measured_value: decimal(20, 6).nullable().optional(),
      text_value: text.nullable().optional(),
      passed: z.boolean().nullable().optional(),
    }).strict(),
    listColumns: ['inspection_id', 'spec_item_id', 'measured_value', 'text_value', 'passed', 'created_at'],
    filters: ['inspection_id', 'spec_item_id'],
    cancellable: false,
  },
  {
    name: 'nonconformances',
    table: 'nonconformance',
    resourceType: 'nonconformance',
    createSchema: ncr,
    updateSchema: ncr.omit({ inspection_id: true, lot_id: true }).partial().strict(),
    listColumns: ['document_no', 'inspection_id', 'lot_id', 'description', 'status', 'created_at'],
    filters: ['inspection_id', 'lot_id', 'status', 'created_at'],
    documentType: 'NCR',
    docDateColumn: 'created_at',
    initialStatus: 'OPEN',
    transitions: { OPEN: ['INVESTIGATING'], INVESTIGATING: ['CAPA', 'CLOSED'] },
    editableStatuses: ['OPEN'],
    cancellable: true,
  },
  {
    name: 'capas',
    table: 'capa',
    resourceType: 'capa',
    createSchema: capa,
    updateSchema: capa.omit({ nonconformance_id: true }).partial().strict(),
    listColumns: ['document_no', 'nonconformance_id', 'root_cause', 'action_plan', 'status', 'created_at'],
    filters: ['nonconformance_id', 'status', 'created_at'],
    documentType: 'CAPA',
    docDateColumn: 'created_at',
    initialStatus: 'OPEN',
    transitions: { OPEN: ['IMPLEMENTED'], IMPLEMENTED: ['VERIFIED'], VERIFIED: ['CLOSED'] },
    editableStatuses: ['OPEN'],
    cancellable: true,
  },
];
