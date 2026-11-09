import { z } from 'zod';

export const executeAiSchema = z
  .object({
    purpose: z.string().min(1).max(100),
    model: z.string().min(1).max(100),
    prompt: z.string().min(1).max(10000),
    system_instructions: z.string().max(2000).optional(),
    context_params: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const aiPolicyCreateSchema = z
  .object({
    version_no: z.number().int().min(1),
    opted_in: z.boolean().default(false),
    save_prompt: z.boolean().default(false),
    allowed_purposes: z.array(z.string().min(1).max(50)).default([]),
    allowed_models: z.array(z.string().min(1).max(100)).default([]),
    training_allowed: z.literal(false).default(false),
    interaction_retention_days: z.number().int().min(0).max(3650).default(30),
    valid_from: z.string().optional(),
    valid_to: z.string().optional().nullable(),
  })
  .strict();

export const aiPolicyUpdateSchema = z
  .object({
    opted_in: z.boolean().optional(),
    save_prompt: z.boolean().optional(),
    allowed_purposes: z.array(z.string().min(1).max(50)).optional(),
    allowed_models: z.array(z.string().min(1).max(100)).optional(),
    interaction_retention_days: z.number().int().min(0).max(3650).optional(),
    valid_to: z.string().optional().nullable(),
  })
  .strict();

export const aiFeedbackCreateSchema = z
  .object({
    interaction_id: z.string().uuid(),
    rating: z.number().int().min(1).max(5).optional().nullable(),
    comment: z.string().max(1000).optional().nullable(),
  })
  .strict();

export const aiUsageQuerySchema = z
  .object({
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    model: z.string().optional(),
  })
  .strict();
