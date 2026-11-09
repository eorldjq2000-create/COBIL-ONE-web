import { z } from 'zod';

export const CalendarParticipantSchema = z
  .object({
    member_id: z.string().uuid(),
    response: z
      .enum(['NEEDS_ACTION', 'ACCEPTED', 'DECLINED', 'TENTATIVE'])
      .optional(),
  })
  .strict();

export const MeetingActSchema = z
  .object({
    action: z.enum(['START', 'FINALIZE']),
    minutes: z.string().max(10000).nullable().optional(),
  })
  .strict();

export const MessageReadSchema = z
  .object({
    message_id: z.string().uuid().optional(),
  })
  .strict();

export const TaskActSchema = z
  .object({
    action: z.enum(['START', 'COMPLETE', 'CANCEL', 'REASSIGN']),
    assignee_id: z.string().uuid().nullable().optional(),
  })
  .strict();

export const ProjectActSchema = z
  .object({
    action: z.enum([
      'ACTIVATE',
      'HOLD',
      'RESUME',
      'COMPLETE',
      'CANCEL',
      'ADD_MEMBER',
      'REMOVE_MEMBER',
    ]),
    member_id: z.string().uuid().optional(),
    valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    valid_to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  })
  .strict();

export const TimesheetActSchema = z
  .object({
    action: z.enum(['SUBMIT', 'APPROVE', 'REJECT', 'ADJUST']),
    minutes: z.number().int().min(1).optional(),
    reason: z.string().max(500).optional(),
  })
  .strict();

export const DocumentVersionCreateSchema = z
  .object({
    file_object_id: z.string().uuid(),
    change_summary: z.string().max(1000).nullable().optional(),
    expected_version: z.number().int().min(1).optional(),
  })
  .strict();

export const RentalContractActSchema = z
  .object({
    action: z.enum(['ACTIVATE', 'SUSPEND', 'RESUME', 'TERMINATE', 'RETURN']),
    reason: z.string().max(500).optional(),
  })
  .strict();

export const RentalContractBillSchema = z
  .object({
    billing_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    amount_krw: z.number().int().min(0).optional(),
    idempotency_key: z.string().min(1).max(200),
  })
  .strict();

export const RentalContractDepositSchema = z
  .object({
    event_type: z.enum(['RECEIPT', 'RETURN', 'FORFEIT']),
    amount_krw: z.number().int().min(1),
    event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    journal_entry_id: z.string().uuid().optional(),
  })
  .strict();

export const HelpdeskActSchema = z
  .object({
    action: z.enum([
      'ASSIGN',
      'REASSIGN',
      'START',
      'RESOLVE',
      'CLOSE',
      'REOPEN',
      'COMMENT',
    ]),
    assignee_id: z.string().uuid().optional(),
    comment: z.string().max(5000).optional(),
    is_internal: z.boolean().optional(),
  })
  .strict();

export const NotificationReadSchema = z
  .object({
    action_url: z.string().max(1000).optional(),
  })
  .strict();
