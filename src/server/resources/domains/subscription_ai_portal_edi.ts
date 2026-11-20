import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts, int, json, date } from './subscription_ai_portal_zod';
import { sftpConfig, vanConfig } from '@/server/edi/w4/schemas';

export const ediResources: ResourceDef[] = [
  {
    name: 'edi-partners',
    table: 'edi_partner',
    resourceType: 'edi_partner',
    requireMfa: true,
    cancellable: true,
    hiddenColumns: ['secret_ref'],
    createSchema: z
      .object({
        party_id: uuid(),
        partner_code: text(),
        schema_version: text(),
        transport: z.enum(['PORTAL', 'SFTP', 'VAN']).default('PORTAL'),
        sender_id: text().optional().nullable(),
        receiver_id: text().optional().nullable(),
        format: z.enum(['X12_004010', 'CUSTOM']).default('X12_004010'),
        require_lot: z.boolean().default(false),
        default_branch_uid: text().optional().nullable(),
        mapping: json().optional().nullable(),
        carrier_map: json().optional().nullable(),
        sftp: sftpConfig.optional().nullable(),
        van: vanConfig.optional().nullable(),
        setup_fee: json().optional().nullable(),
        counters: json().optional().nullable(),
        last_test: json().optional().nullable(),
        secret_ref: text().optional().nullable(),
        archived_at: ts().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        schema_version: text().optional(),
        transport: z.enum(['PORTAL', 'SFTP', 'VAN']).optional(),
        sender_id: text().optional().nullable(),
        receiver_id: text().optional().nullable(),
        format: z.enum(['X12_004010', 'CUSTOM']).optional(),
        require_lot: z.boolean().optional(),
        default_branch_uid: text().optional().nullable(),
        mapping: json().optional().nullable(),
        carrier_map: json().optional().nullable(),
        sftp: sftpConfig.optional().nullable(),
        van: vanConfig.optional().nullable(),
        setup_fee: json().optional().nullable(),
        counters: json().optional().nullable(),
        last_test: json().optional().nullable(),
        secret_ref: text().optional().nullable(),
        archived_at: ts().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'party_id',
      'partner_code',
      'schema_version',
      'status',
      'transport',
      'sender_id',
      'receiver_id',
      'format',
      'require_lot',
      'default_branch_uid',
      'credential_set',
      'created_at',
    ],
    filters: ['party_id', 'partner_code', 'status', 'transport', 'format'],
  },
  {
    name: 'edi-item-maps',
    readOnly: true,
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
    readOnly: true,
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
      'attempt_count',
    ],
    filters: ['edi_partner_id', 'direction', 'status'],
  },
  {
    name: 'edi-acknowledgements',
    readOnly: true,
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
