import crypto from 'node:crypto';
import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts } from './subscription_ai_portal_zod';

export const portalResources: ResourceDef[] = [
  {
    name: 'portal-principals',
    table: 'portal_principal',
    resourceType: 'portal_principal',
    requireMfa: true,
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
    requireMfa: true,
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

export const privacyRequestsResource: ResourceDef = {
  name: 'privacy-requests',
  table: 'privacy_request',
  resourceType: 'privacy_request',
  requireMfa: true,
  cancellable: true,
  hiddenColumns: ['subject_email_hash'],
  initialStatus: 'RECEIVED',
  transitions: {
    RECEIVED: ['IN_PROGRESS', 'REJECTED'],
    IN_PROGRESS: ['COMPLETED', 'REJECTED'],
  },
  editableStatuses: ['RECEIVED', 'IN_PROGRESS'],
  createSchema: z
    .object({
      request_type: z.enum(['ACCESS', 'CORRECTION', 'DELETION', 'SUSPENSION']),
      subject_email_hash: z.string().length(64).regex(/^[0-9a-f]{64}$/),
      due_at: ts(),
      memo: text().optional().nullable(),
    })
    .strict(),
  updateSchema: z
    .object({
      handled_by: uuid().optional().nullable(),
      memo: text().optional().nullable(),
    })
    .strict(),
  listColumns: [
    'request_type',
    'due_at',
    'status',
    'handled_by',
    'created_at',
  ],
  filters: ['request_type', 'status'],
};

export const supportAccessResource: ResourceDef = {
  name: 'support-access',
  table: 'support_access',
  resourceType: 'support_access',
  requireMfa: true,
  cancellable: true,
  initialStatus: 'ACTIVE',
  transitions: {
    ACTIVE: ['REVOKED', 'EXPIRED'],
  },
  editableStatuses: ['ACTIVE'],
  createSchema: z
    .object({
      granted_by: uuid(),
      expires_at: ts(),
      scope: z.enum(['READ_ONLY', 'FULL']).default('READ_ONLY'),
      reason: text().optional().nullable(),
    })
    .strict(),
  updateSchema: z
    .object({
      expires_at: ts().optional(),
      revoked_at: ts().optional().nullable(),
      reason: text().optional().nullable(),
    })
    .strict(),
  listColumns: [
    'granted_by',
    'granted_at',
    'expires_at',
    'scope',
    'revoked_at',
    'status',
    'created_at',
  ],
  filters: ['scope', 'status', 'granted_by'],
};

export const pgr8R4PortalResources: ResourceDef[] = [
  privacyRequestsResource,
  supportAccessResource,
];
