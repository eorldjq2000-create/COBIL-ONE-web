import { z } from 'zod';
import type { ResourceDef } from '../types';
import { date, nonnegativeMoney, requiredText, text, timestamp, uuid } from './quality_finance_values';

const hold = z.object({
  lot_id: uuid,
  reason: requiredText,
  placed_at: timestamp.optional(),
  released_at: timestamp.nullable().optional(),
  released_by: uuid.nullable().optional(),
}).strict();

const calibration = z.object({
  instrument_code: requiredText,
  calibrated_on: date,
  due_on: date,
  result: requiredText,
  certificate_file_id: uuid.nullable().optional(),
}).strict();

const certificate = z.object({
  certificate_no: requiredText,
  source_type: requiredText,
  source_id: uuid,
  issued_on: date,
  file_object_id: uuid.nullable().optional(),
}).strict();

const claim = z.object({
  claim_no: requiredText,
  claim_type: z.enum(['CUSTOMER', 'SUPPLIER']),
  party_id: uuid,
  item_id: uuid.nullable().optional(),
  lot_id: uuid.nullable().optional(),
  source_doc_type: text.nullable().optional(),
  source_doc_id: uuid.nullable().optional(),
  defect_description: requiredText,
  claimed_amount_krw: nonnegativeMoney.optional(),
  capa_id: uuid.nullable().optional(),
}).strict();

export const qualityClaimResources: ResourceDef[] = [
  {
    name: 'quality-holds',
    table: 'quality_hold',
    resourceType: 'quality_hold',
    createSchema: hold,
    updateSchema: hold.omit({ lot_id: true, placed_at: true }).partial().strict(),
    listColumns: ['lot_id', 'reason', 'placed_at', 'released_at', 'released_by', 'created_at'],
    filters: ['lot_id', 'placed_at'],
    cancellable: true,
  },
  {
    name: 'calibrations',
    table: 'calibration',
    resourceType: 'calibration',
    createSchema: calibration,
    updateSchema: calibration.omit({ instrument_code: true, calibrated_on: true }).partial().strict(),
    listColumns: ['instrument_code', 'calibrated_on', 'due_on', 'result', 'certificate_file_id', 'created_at'],
    filters: ['calibrated_on'],
    cancellable: true,
  },
  {
    name: 'quality-certificates',
    table: 'quality_certificate',
    resourceType: 'quality_certificate',
    createSchema: certificate,
    updateSchema: certificate.omit({ certificate_no: true, source_type: true, source_id: true }).partial().strict(),
    listColumns: ['certificate_no', 'source_type', 'source_id', 'issued_on', 'file_object_id', 'created_at'],
    filters: ['source_id', 'issued_on'],
    cancellable: true,
  },
  {
    name: 'quality-claims',
    table: 'quality_claim',
    resourceType: 'quality_claim',
    createSchema: claim,
    updateSchema: claim.pick({ defect_description: true }).partial().strict(),
    listColumns: ['claim_no', 'claim_type', 'party_id', 'item_id', 'lot_id', 'defect_description', 'claimed_amount_krw', 'status', 'source_doc_id', 'created_at'],
    filters: ['party_id', 'item_id', 'lot_id', 'source_doc_id', 'capa_id', 'status', 'created_at'],
    initialStatus: 'RECEIVED',
    transitions: {
      RECEIVED: ['INVESTIGATING'],
      INVESTIGATING: ['ACCEPTED', 'REJECTED'],
      ACCEPTED: ['RESOLVED'],
      REJECTED: ['RESOLVED'],
      RESOLVED: ['CLOSED'],
    },
    editableStatuses: ['RECEIVED'],
    cancellable: true,
  },
];
