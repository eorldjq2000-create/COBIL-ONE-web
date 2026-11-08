import { z } from 'zod';
import { id, version, text } from '@/server/trade/w4/schemas';

// 승인된 채널 프로필 인계 전 임의 접속 대상과 비밀 JSON을 저장하지 않는다.
export const sftpConfig = z
  .object({
    host: z.string().optional(),
    port: z.number().int().optional(),
    user: z.string().optional(),
    path_in: z.string().optional(),
    path_out: z.string().optional(),
    host_key_sha256: z.string().optional(),
  })
  .strict();
export const vanConfig = z
  .object({
    provider: z.string().optional(),
    mailbox_id: z.string().optional(),
    routing_id: z.string().optional(),
  })
  .strict();
export const partnerConfig = z.object({}).strict();
export const credentialsSchema = z.object({
  row_version: version,
  credential_ref: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/),
}).strict();
export const receiveSchema = z.object({
  edi_partner_id: id,
  direction: z.literal('IN'),
  message_type: text,
  partner_message_id: text,
  schema_version: text,
  raw_file_id: id,
}).strict();
export const ediVersionSchema = z.object({ row_version: version }).strict();
export const ackSchema = z.object({
  row_version: version,
  partner_message_id: text,
  ack_code: text,
  received_at: z.iso.datetime({ offset: true }),
}).strict();
