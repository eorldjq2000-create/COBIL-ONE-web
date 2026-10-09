import { z } from 'zod';
import { validateRecipient, type Recipient } from '@/lib/logistics/issue/recipient';

export const ALLOWED_CARRIER_CODES = ['EPOST', 'CJ', 'HANJIN', 'LOTTE', 'LOGEN'] as const;
export type AllowedCarrierCode = (typeof ALLOWED_CARRIER_CODES)[number];

export const PARCEL_SIZES = ['S', 'M', 'L'] as const;
export type ParcelSize = (typeof PARCEL_SIZES)[number];

export const FARE_TYPES = ['CREDIT', 'COLLECT'] as const;
export type FareType = (typeof FARE_TYPES)[number];

export interface ParcelSpecInput {
  item_name: string;
  size: ParcelSize;
  weight_kg?: number;
  fare_type?: FareType;
  memo?: string;
}

export interface IssueInput {
  shipment_id: string;
  carrier_code: AllowedCarrierCode;
  recipient: Recipient;
  parcel: ParcelSpecInput;
  boxes: number;
}

export type ParseIssueInputResult =
  | { ok: true; data: IssueInput }
  | { ok: false; status: 400; code: 'INVALID_INPUT'; field?: string; message: string };

const recipientSchema = z
  .object({
    name: z.string(),
    phone: z.string(),
    zip: z.string(),
    address: z.string(),
    address_detail: z.string().optional(),
  })
  .strict();

const parcelSchema = z
  .object({
    item_name: z.string().min(1).max(50),
    size: z.enum(PARCEL_SIZES),
    weight_kg: z.number().positive().max(30).optional(),
    fare_type: z.enum(FARE_TYPES).optional(),
    memo: z.string().max(100).optional(),
  })
  .strict();

const issueInputSchema = z
  .object({
    shipment_id: z.string().min(1),
    carrier_code: z.enum(ALLOWED_CARRIER_CODES),
    recipient: recipientSchema,
    parcel: parcelSchema,
    boxes: z.number().int().min(1).max(10),
  })
  .strict();

export function parseIssueInput(body: unknown): ParseIssueInputResult {
  const parsed = issueInputSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const field = firstIssue ? firstIssue.path.join('.') : undefined;
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      field,
      message: firstIssue?.message || '허용되지 않은 필드가 있거나 형식이 잘못되었습니다.',
    };
  }

  const { shipment_id, carrier_code, recipient, parcel, boxes } = parsed.data;
  const recipientResult = validateRecipient(recipient);
  if (!recipientResult.ok) {
    const firstErr = recipientResult.errors[0];
    const field = firstErr ? `recipient.${firstErr.field}` : 'recipient';
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      field,
      message: firstErr?.message || '받는 사람 정보가 올바르지 않습니다.',
    };
  }

  return {
    ok: true,
    data: {
      shipment_id,
      carrier_code,
      recipient: recipientResult.value,
      parcel,
      boxes,
    },
  };
}
