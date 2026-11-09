import { z } from 'zod';

export const Uuid = z.string().uuid().transform(value => value.toLowerCase());
export const Version = z.number().int().min(1).max(2147483647);
export const DocumentType = z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/);
const MoneyText = z.string().regex(/^(0|[1-9][0-9]{0,18})$/)
  .refine(value => {
    try {
      return BigInt(value) <= BigInt('9223372036854775807');
    } catch {
      return false;
    }
  });
export const Money = z.union([
  MoneyText,
  z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(String),
  z.bigint().nonnegative().max(BigInt('9223372036854775807')).transform(String),
]);
const unique = (values: string[]) => new Set(values).size === values.length;
export const FileIds = z.array(Uuid).max(20).refine(unique);
export const Conditions = z.object({
  amount_gte: Money.optional(),
  amount_lt: Money.optional(),
  org_unit_ids: z.array(Uuid).min(1).max(100).refine(unique).optional(),
  role_codes: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/))
    .min(1).max(50).refine(unique).optional(),
}).strict().refine(value => {
  if (value.amount_gte === undefined || value.amount_lt === undefined) return true;
  try {
    return BigInt(value.amount_gte) < BigInt(value.amount_lt);
  } catch {
    return false;
  }
});

export const ApproverRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('MEMBER'), member_id: Uuid }).strict(),
  z.object({ type: z.literal('ORG_HEAD'), org_unit_level: z.number().int().min(0).max(20) }).strict(),
  z.object({ type: z.literal('ROLE'), role_code: z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/) }).strict(),
]);
export const DefinitionStepSchema = z.object({
  step_no: z.number().int().min(1).max(100),
  parallel_group: z.string().regex(/^[A-Za-z0-9_-]{1,50}$/).nullable().default(null),
  completion_rule: z.enum(['ALL', 'ANY', 'QUORUM']).default('ALL'),
  quorum_count: z.number().int().min(1).max(100).nullable().default(null),
  approver_rule: ApproverRuleSchema,
  allow_counter_approval: z.boolean().default(false),
}).strict().refine(step => step.completion_rule === 'QUORUM'
  ? step.quorum_count !== null : step.quorum_count === null);

export const FormFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/)
    .refine(value => !/secret|password|token|signature|account|resident|card|phone|email|address/i.test(value)),
  type: z.enum(['TEXT', 'INTEGER', 'BOOLEAN', 'DATE', 'CONSENT', 'FILE']),
  required: z.boolean(),
  max_length: z.number().int().min(1).max(1000).optional(),
}).strict().refine(field => field.type === 'TEXT' || field.max_length === undefined);
export const FormSchema = z.object({
  fields: z.array(FormFieldSchema).max(30).refine(fields => unique(fields.map(field => field.key))),
  signature_required: z.boolean().default(false),
}).strict();
export const DefinitionSchema = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{0,49}$/),
  document_type: DocumentType,
  condition: Conditions,
  form: FormSchema,
  steps: z.array(DefinitionStepSchema).min(1).max(50),
}).strict().superRefine((value, ctx) => {
  const keys = value.steps.map(step => `${step.step_no}:${step.parallel_group ?? ''}`);
  if (!unique(keys)) ctx.addIssue({ code: 'custom', message: 'Duplicate stage' });
  const stages = new Map<number, number>();
  for (const step of value.steps) stages.set(step.step_no, (stages.get(step.step_no) ?? 0) + 1);
  if (value.steps.some(step => (stages.get(step.step_no) ?? 0) > 1 && !step.parallel_group)) {
    ctx.addIssue({ code: 'custom', message: 'Parallel groups are required' });
  }
  const members = value.steps.filter(step => step.approver_rule.type === 'MEMBER')
    .map(step => `${step.step_no}:${step.approver_rule.type === 'MEMBER' ? step.approver_rule.member_id : ''}`);
  if (!unique(members)) ctx.addIssue({ code: 'custom', message: 'Duplicate approver' });
});
export type DefinitionInput = z.infer<typeof DefinitionSchema>;
export type FormSpec = z.infer<typeof FormSchema>;
export const EmptyQuery = z.object({}).strict();
