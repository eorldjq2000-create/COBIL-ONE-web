import { z } from 'zod';
import { HttpError } from '../../http/errors';
import { FormSchema, Uuid, type FormSpec } from './schema';

export function validateForm(spec: FormSpec, values: Record<string, unknown>, attachmentIds: string[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const field of spec.fields) {
    let schema: z.ZodType;
    switch (field.type) {
      case 'TEXT': schema = z.string().trim().min(1).max(field.max_length ?? 1000); break;
      case 'INTEGER': schema = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER); break;
      case 'BOOLEAN': schema = z.boolean(); break;
      case 'CONSENT': schema = z.literal(true); break;
      case 'DATE': schema = z.iso.date(); break;
      case 'FILE': schema = Uuid.refine(id => attachmentIds.includes(id)); break;
    }
    shape[field.key] = field.required ? schema : schema.optional();
  }
  const parsed = z.object(shape).strict().safeParse(values);
  if (!parsed.success) throw new HttpError(400, 'APPROVAL_FORM_INVALID', '양식의 필수값과 형식을 확인해 주세요');
  if (spec.signature_required) {
    throw new HttpError(503, 'APPROVAL_SIGNATURE_INTEGRATION_REQUIRED', '서명 증거의 원문 버전 연계가 필요합니다');
  }
  return parsed.data;
}

export function readForm(value: unknown) {
  const parsed = FormSchema.safeParse(value);
  if (!parsed.success) throw new HttpError(409, 'APPROVAL_FORM_INVALID', '양식 버전을 다시 등록해 주세요');
  return parsed.data;
}
