import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts, int, json, date } from './subscription_ai_portal_zod';

export const ediResources: ResourceDef[] = [
  {
    name: 'edi-partners',
    table: 'edi_partner',
    resourceType: 'edi_partner',
    cancellable: true,
    createSchema: z
      .object({
        party_id: uuid(),
        partner_code: text(),
        schema_version: text(),
      })
      .strict(),
    updateSchema: z
      .object({
        schema_version: text().optional(),
      })
      .strict(),
    listColumns: [
      'party_id',
      'partner_code',
      'schema_version',
      'status',
      'created_at',
    ],
    filters: ['party_id', 'partner_code', 'status'],
  },
  {
    name: 'edi-item-maps',
    table: 'edi_item_map',
    resourceType: 'edi_item_map',
    cancellable: true,
    createSchema: z
      .object({
        edi_partner_id: uuid(),
        partner_item_code: text(),
        item_id: uuid(),
        valid_from: date(),
        valid_to: date().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        item_id: uuid().optional(),
        valid_to: date().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'edi_partner_id',
      'partner_item_code',
      'item_id',
      'valid_from',
      'valid_to',
      'created_at',
    ],
    filters: ['edi_partner_id', 'partner_item_code', 'valid_from'],
  },
  {
    name: 'edi-documents',
    table: 'edi_document',
    resourceType: 'edi_document',
    cancellable: true,
    initialStatus: 'RECEIVED',
    transitions: {
      RECEIVED: ['VALIDATED'],
      QUEUED: ['VALIDATED'],
      VALIDATED: ['PROCESSED', 'ACKED', 'FAILED'],
    },
    editableStatuses: ['RECEIVED', 'QUEUED'],
    createSchema: z
      .object({
        edi_partner_id: uuid(),
        direction: z.enum(['IN', 'OUT']),
        message_type: text(),
        partner_message_id: text(),
        schema_version: text(),
        raw_file_id: uuid().optional().nullable(),
        attempt_count: int(0).optional(),
      })
      .strict(),
    updateSchema: z
      .object({
        schema_version: text().optional(),
        attempt_count: int(0).optional(),
      })
      .strict(),
    listColumns: [
      'edi_partner_id',
      'direction',
      'message_type',
      'partner_message_id',
      'schema_version',
      'status',
      'created_at',
    ],
    filters: ['edi_partner_id', 'direction', 'status'],
  },
  {
    name: 'edi-acknowledgements',
    table: 'edi_acknowledgement',
    resourceType: 'edi_acknowledgement',
    cancellable: true,
    hiddenColumns: ['payload'],
    createSchema: z
      .object({
        edi_document_id: uuid(),
        ack_code: text(),
        received_at: ts(),
        payload: json(),
      })
      .strict(),
    listColumns: [
      'edi_document_id',
      'ack_code',
      'received_at',
      'created_at',
    ],
    filters: ['edi_document_id', 'ack_code', 'received_at'],
  },
];
