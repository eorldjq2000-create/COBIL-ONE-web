import net from 'node:net';
import { z } from 'zod';
import { EdiMappingSchema } from '@/lib/scm/edi/ediMapping';
import { isPublicAddress } from '@/lib/webhooks/ssrfGuard';

export class PartnerInputError extends Error {
  readonly code: 'FIELD_NOT_ALLOWED' | 'INVALID_INPUT';
  readonly field: string;
  readonly status = 400;

  constructor(code: 'FIELD_NOT_ALLOWED' | 'INVALID_INPUT', field: string) {
    super(`${code}: ${field}`);
    this.name = 'PartnerInputError';
    this.code = code;
    this.field = field;
  }
}

const FORBIDDEN_CREATE = new Set(['setup_fee', 'status', 'counters', 'has_secret', 'secret_set_at', 'archived_at', 'rev']);
const FORBIDDEN_UPDATE = new Set(['client_id', 'setup_fee', 'status', 'counters', 'has_secret', 'secret_set_at', 'archived_at']);
const ID_REGEX = /^[A-Za-z0-9 ]{1,15}$/;
const HOST_KEY_REGEX = /^SHA256:[A-Za-z0-9+/]{43}=?$/;

function validateSftpHost(host: string): void {
  if (typeof host !== 'string' || host.trim() === '') throw new PartnerInputError('INVALID_INPUT', 'sftp.host');
  const stripped = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (net.isIP(stripped) !== 0 && !isPublicAddress(stripped)) {
    throw new PartnerInputError('INVALID_INPUT', 'sftp.host');
  }
}

const SftpSchema = z.object({
  host: z.string().min(1),
  port: z.number().int().min(1).max(65535),
  user: z.string().min(1),
  path_in: z.string().min(1),
  path_out: z.string().min(1),
  host_key_sha256: z.string().regex(HOST_KEY_REGEX),
}).strict();

const VanSchema = z.object({ provider: z.literal('MOCK') }).strict();

export interface CreatePartnerInput {
  client_id: string;
  transport: 'PORTAL' | 'SFTP' | 'VAN';
  sender_id: string;
  receiver_id: string;
  format: 'X12_004010' | 'CUSTOM';
  require_lot?: boolean;
  default_branch_uid?: string | null;
  mapping?: z.infer<typeof EdiMappingSchema>;
  carrier_map?: Record<string, string>;
  sftp?: z.infer<typeof SftpSchema>;
  van?: z.infer<typeof VanSchema>;
}

export interface UpdatePartnerInput {
  rev: number;
  action?: 'TO_TEST' | 'GO_LIVE' | 'PAUSE' | 'RESUME';
  transport?: 'PORTAL' | 'SFTP' | 'VAN';
  sender_id?: string;
  receiver_id?: string;
  format?: 'X12_004010' | 'CUSTOM';
  require_lot?: boolean;
  default_branch_uid?: string | null;
  mapping?: z.infer<typeof EdiMappingSchema>;
  carrier_map?: Record<string, string>;
  sftp?: z.infer<typeof SftpSchema>;
  van?: z.infer<typeof VanSchema>;
}

function checkCarrierMap(carrier_map: unknown): void {
  if (typeof carrier_map !== 'object' || carrier_map === null || Array.isArray(carrier_map)) {
    throw new PartnerInputError('INVALID_INPUT', 'carrier_map');
  }
  const entries = Object.entries(carrier_map as Record<string, unknown>);
  if (entries.length > 50) throw new PartnerInputError('INVALID_INPUT', 'carrier_map');
  for (const [, val] of entries) {
    if (typeof val !== 'string') throw new PartnerInputError('INVALID_INPUT', 'carrier_map');
  }
}

function checkOptionalFields(obj: Record<string, unknown>): void {
  if (obj.sender_id !== undefined && (typeof obj.sender_id !== 'string' || !ID_REGEX.test(obj.sender_id))) {
    throw new PartnerInputError('INVALID_INPUT', 'sender_id');
  }
  if (obj.receiver_id !== undefined && (typeof obj.receiver_id !== 'string' || !ID_REGEX.test(obj.receiver_id))) {
    throw new PartnerInputError('INVALID_INPUT', 'receiver_id');
  }
  if (obj.format !== undefined && obj.format !== 'X12_004010' && obj.format !== 'CUSTOM') {
    throw new PartnerInputError('INVALID_INPUT', 'format');
  }
  if (obj.require_lot !== undefined && typeof obj.require_lot !== 'boolean') {
    throw new PartnerInputError('INVALID_INPUT', 'require_lot');
  }
  if (obj.default_branch_uid !== undefined && obj.default_branch_uid !== null && typeof obj.default_branch_uid !== 'string') {
    throw new PartnerInputError('INVALID_INPUT', 'default_branch_uid');
  }
  if (obj.mapping !== undefined && !EdiMappingSchema.safeParse(obj.mapping).success) {
    throw new PartnerInputError('INVALID_INPUT', 'mapping');
  }
  if (obj.carrier_map !== undefined) checkCarrierMap(obj.carrier_map);
  if (obj.sftp !== undefined) {
    const sRes = SftpSchema.safeParse(obj.sftp);
    if (!sRes.success) {
      const issue = sRes.error.issues[0];
      throw new PartnerInputError('INVALID_INPUT', issue?.path?.length ? `sftp.${issue.path.join('.')}` : 'sftp');
    }
    validateSftpHost(sRes.data.host);
  }
  if (obj.van !== undefined && !VanSchema.safeParse(obj.van).success) {
    throw new PartnerInputError('INVALID_INPUT', 'van.provider');
  }
}

export function validateCreatePartnerInput(raw: unknown): CreatePartnerInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new PartnerInputError('INVALID_INPUT', 'body');
  const obj = raw as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_CREATE.has(k)) throw new PartnerInputError('FIELD_NOT_ALLOWED', k);
  }
  if (typeof obj.client_id !== 'string' || !obj.client_id.trim()) throw new PartnerInputError('INVALID_INPUT', 'client_id');
  if (obj.transport !== 'PORTAL' && obj.transport !== 'SFTP' && obj.transport !== 'VAN') {
    throw new PartnerInputError('INVALID_INPUT', 'transport');
  }
  if (typeof obj.sender_id !== 'string' || !ID_REGEX.test(obj.sender_id)) throw new PartnerInputError('INVALID_INPUT', 'sender_id');
  if (typeof obj.receiver_id !== 'string' || !ID_REGEX.test(obj.receiver_id)) throw new PartnerInputError('INVALID_INPUT', 'receiver_id');
  if (obj.format !== 'X12_004010' && obj.format !== 'CUSTOM') throw new PartnerInputError('INVALID_INPUT', 'format');

  if (obj.transport === 'SFTP' && !obj.sftp) throw new PartnerInputError('INVALID_INPUT', 'sftp');
  if (obj.transport === 'VAN' && !obj.van) throw new PartnerInputError('INVALID_INPUT', 'van');

  checkOptionalFields(obj);
  return raw as CreatePartnerInput;
}

export function validateUpdatePartnerInput(raw: unknown): UpdatePartnerInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new PartnerInputError('INVALID_INPUT', 'body');
  const obj = raw as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_UPDATE.has(k)) throw new PartnerInputError('FIELD_NOT_ALLOWED', k);
  }
  if (typeof obj.rev !== 'number' || !Number.isInteger(obj.rev) || obj.rev < 1) {
    throw new PartnerInputError('INVALID_INPUT', 'rev');
  }
  if (obj.action !== undefined) {
    const valid = ['TO_TEST', 'GO_LIVE', 'PAUSE', 'RESUME'];
    if (typeof obj.action !== 'string' || !valid.includes(obj.action)) throw new PartnerInputError('INVALID_INPUT', 'action');
  }
  if (obj.transport !== undefined && obj.transport !== 'PORTAL' && obj.transport !== 'SFTP' && obj.transport !== 'VAN') {
    throw new PartnerInputError('INVALID_INPUT', 'transport');
  }
  checkOptionalFields(obj);
  return raw as UpdatePartnerInput;
}
