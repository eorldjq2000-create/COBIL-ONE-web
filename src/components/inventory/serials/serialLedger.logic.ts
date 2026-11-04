import { SerialItem, SerialStatus } from './types';

export function filterSerials(
  serials: SerialItem[],
  query: string,
  status: string
): SerialItem[] {
  let result = serials;

  if (status && status !== 'ALL') {
    result = result.filter((s) => s.status === status);
  }

  const q = query.trim().toLowerCase();
  if (q) {
    result = result.filter((s) => {
      const serialMatch = String(s.serial || s.serial_number || '').toLowerCase().includes(q);
      const itemMatch = String(s.item_name || s.item_id || '').toLowerCase().includes(q);
      const clientMatch = String(s.client_name || '').toLowerCase().includes(q);
      return serialMatch || itemMatch || clientMatch;
    });
  }

  return result;
}

export function isWarrantyExpired(warrantyUntil?: string | null, now = new Date()): boolean {
  if (!warrantyUntil) return false;
  const d = new Date(warrantyUntil);
  if (isNaN(d.getTime())) return false;
  return d.getTime() < now.getTime();
}

export function parseSerialInputList(rawText: string): string[] {
  if (!rawText || typeof rawText !== 'string') return [];
  return rawText
    .split(/[\n,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
