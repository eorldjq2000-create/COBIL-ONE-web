import crypto from 'node:crypto';
import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts } from './subscription_ai_portal_zod';

export const portalResources: ResourceDef[] = [
  {
    name: 'portal-principals',
    table: 'portal_principal',
    resourceType: 'portal_principal',
    cancellable: true,
    hiddenColumns: ['email_hmac'],
    createSchema: z
      .object({
        party_id: uuid(),
        auth_user_id: uuid().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        auth_user_id: uuid().optional().nullable(),
      })
      .strict(),
    listColumns: ['party_id', 'auth_user_id', 'status', 'created_at'],
    filters: ['party_id', 'status'],
  },
  {
    name: 'portal-invites',
    table: 'portal_invite',
    resourceType: 'portal_invite',
    cancellable: true,
    hiddenColumns: ['token_hash'],
    initialStatus: 'PENDING',
    transitions: {
      PENDING: ['ACCEPTED', 'EXPIRED', 'REVOKED'],
    },
    editableStatuses: ['PENDING'],
    beforeInsert: (row) => ({
      ...row,
      token_hash: crypto.randomBytes(32),
    }),
    createSchema: z
      .object({
        party_id: uuid(),
        expires_at: ts(),
      })
      .strict(),
    updateSchema: z
      .object({
        expires_at: ts().optional(),
      })
      .strict(),
    listColumns: ['party_id', 'expires_at', 'status', 'created_at'],
    filters: ['party_id', 'status', 'expires_at'],
  },
  {
    name: 'portal-document-accesses',
    table: 'portal_document_access',
    resourceType: 'portal_document_access',
    cancellable: true,
    createSchema: z
      .object({
        portal_principal_id: uuid(),
        document_type: text(),
        document_id: uuid(),
        published_at: ts(),
        expires_at: ts().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        expires_at: ts().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'portal_principal_id',
      'document_type',
      'document_id',
      'published_at',
      'expires_at',
      'created_at',
    ],
    filters: ['portal_principal_id', 'document_type', 'published_at'],
  },
];
