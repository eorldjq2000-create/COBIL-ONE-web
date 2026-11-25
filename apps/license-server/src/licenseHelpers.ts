import { randomBytes } from 'node:crypto';
import { escapeCsvCell, sha256Hex } from './crypto.js';
import type { LicenseCodeRecord } from './types.js';

export const DAY_MS = 86_400_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashLicenseCode(raw: string): string {
  return sha256Hex(normalizeCode(raw));
}

export function generatePlainLicenseCode(): string {
  const bytes = randomBytes(16);
  let chars = '';
  for (let i = 0; i < 16; i++) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

export function computeDaysRemaining(expiresAtMs: number, nowMs: number): number {
  const diff = expiresAtMs - nowMs;
  return diff >= 0 ? Math.ceil(diff / DAY_MS) : Math.floor(diff / DAY_MS);
}

export function formatDDayLabel(daysRemaining: number): string {
  if (daysRemaining > 0) return `D-${daysRemaining}`;
  if (daysRemaining === 0) return 'D-0';
  return `D+${Math.abs(daysRemaining)}`;
}

export function buildBatchCsv(items: Array<{ plainCode: string; record: LicenseCodeRecord }>): string {
  const header = 'code,batch_id,sales_channel,external_order_id,duration_days,purchased_at,memo';
  const rows = items.map(({ plainCode, record }) =>
    [
      escapeCsvCell(plainCode),
      escapeCsvCell(record.batchId),
      escapeCsvCell(record.salesChannel),
      escapeCsvCell(record.externalOrderId),
      escapeCsvCell(record.durationDays),
      escapeCsvCell(new Date(record.purchasedAt).toISOString()),
      escapeCsvCell(record.memo),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
