import { formatKstDateTime, formatKstDate } from '@/lib/kst';

export function maskEmail(email?: string | null): string {
  if (!email || typeof email !== 'string') return '-';
  const parts = email.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function maskPhone(phone?: string | null): string {
  if (!phone || typeof phone !== 'string') return '-';
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-****-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-***-${digits.slice(6)}`;
  }
  return '***-****-****';
}

export function maskName(name?: string | null): string {
  if (!name || typeof name !== 'string') return '-';
  const trimmed = name.trim();
  if (trimmed.length <= 1) return trimmed;
  if (trimmed.length === 2) return `${trimmed[0]}*`;
  return `${trimmed[0]}${'*'.repeat(trimmed.length - 2)}${trimmed[trimmed.length - 1]}`;
}

export function formatWon(val: number | null | undefined): string {
  const num = typeof val === 'number' && !isNaN(val) ? val : 0;
  return `${new Intl.NumberFormat('ko-KR').format(num)}원`;
}

export function formatNumber(val: number | null | undefined): string {
  const num = typeof val === 'number' && !isNaN(val) ? val : 0;
  return new Intl.NumberFormat('ko-KR').format(num);
}

export function formatDateSafe(ts: any): string {
  if (!ts) return '-';
  return formatKstDate(ts) || '-';
}

export function formatDateTimeSafe(ts: any): string {
  if (!ts) return '-';
  return formatKstDateTime(ts, 'locale') || '-';
}
