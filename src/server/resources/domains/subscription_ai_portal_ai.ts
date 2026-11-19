import { z } from 'zod';
import type { ResourceDef } from '../types';
import { uuid, text, ts, int, json, big } from './subscription_ai_portal_zod';

export const aiResources: ResourceDef[] = [
  {
    name: 'ai-policies',
    table: 'ai_policy',
    resourceType: 'ai_policy',
    cancellable: true,
    createSchema: z
      .object({
        version_no: int(1),
        opted_in: z.boolean().optional(),
        save_prompt: z.boolean().optional(),
        training_allowed: z.literal(false).optional(),
        interaction_retention_days: int(0).optional(),
        valid_from: ts(),
        valid_to: ts().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        opted_in: z.boolean().optional(),
        save_prompt: z.boolean().optional(),
        interaction_retention_days: int(0).optional(),
        valid_to: ts().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'version_no',
      'opted_in',
      'save_prompt',
      'interaction_retention_days',
      'valid_from',
      'valid_to',
      'created_at',
    ],
    filters: ['version_no', 'valid_from'],
  },
  {
    name: 'ai-interactions',
    table: 'ai_interaction',
    resourceType: 'ai_interaction',
    cancellable: true,
    cancelStatuses: ['RECEIVED', 'REDACTED', 'SENT', 'FAILED'],
    hiddenColumns: ['prompt_ciphertext', 'response_ciphertext'],
    initialStatus: 'RECEIVED',
    transitions: {
      RECEIVED: ['REDACTED'],
      REDACTED: ['SENT'],
      SENT: ['COMPLETED', 'FAILED'],
    },
    editableStatuses: ['RECEIVED'],
    createSchema: z
      .object({
        policy_id: uuid(),
        purpose: text(),
        model: text(),
        redaction_summary: json(),
        occurred_at: ts().optional(),
      })
      .strict(),
    updateSchema: z
      .object({
        purpose: text().optional(),
        model: text().optional(),
        redaction_summary: json().optional(),
      })
      .strict(),
    listColumns: [
      'policy_id',
      'purpose',
      'model',
      'status',
      'occurred_at',
      'created_at',
    ],
    filters: ['policy_id', 'status', 'occurred_at'],
  },
  {
    name: 'ai-feedbacks',
    table: 'ai_feedback',
    resourceType: 'ai_feedback',
    cancellable: true,
    createSchema: z
      .object({
        interaction_id: uuid(),
        member_id: uuid(),
        rating: int(1, 5).optional().nullable(),
        comment: text().optional().nullable(),
      })
      .strict(),
    updateSchema: z
      .object({
        rating: int(1, 5).optional().nullable(),
        comment: text().optional().nullable(),
      })
      .strict(),
    listColumns: [
      'interaction_id',
      'member_id',
      'rating',
      'comment',
      'created_at',
    ],
    filters: ['interaction_id', 'member_id'],
  },
  {
    name: 'ai-usage-ledgers',
    table: 'ai_usage_ledger',
    resourceType: 'ai_usage_ledger',
    readOnly: true,
    cancellable: false,
    hiddenColumns: ['input_tokens', 'output_tokens'],
    createSchema: z
      .object({
        interaction_id: uuid().optional().nullable(),
        model: text(),
        input_tokens: big('nonneg').optional(),
        output_tokens: big('nonneg').optional(),
        cost_krw: big('nonneg').optional(),
        occurred_at: ts(),
        idempotency_key: text(),
      })
      .strict(),
    listColumns: [
      'interaction_id',
      'model',
      'cost_krw',
      'occurred_at',
      'idempotency_key',
      'created_at',
    ],
    filters: ['interaction_id', 'occurred_at'],
  },
];
