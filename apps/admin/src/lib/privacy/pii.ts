import { createHash } from 'crypto';

export function maskSubjectName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length <= 1) return trimmed;
  const firstChar = trimmed[0];
  const maskLength = Math.min(Math.max(trimmed.length - 1, 1), 4);
  return `${firstChar}${'*'.repeat(maskLength)}`;
}

export function hashContact(contact: string): string {
  const normalized = contact.trim().replace(/[-\s]/g, '');
  return createHash('sha256').update(normalized).digest('hex');
}

export function buildSubjectRef(name: string, contact: string): string {
  const masked = maskSubjectName(name);
  const hashPrefix = hashContact(contact).slice(0, 10);
  return `${masked} (hash:${hashPrefix})`;
}

export function containsRawPii(text: string): boolean {
  if (!text) return false;
  // Raw Email regex
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
  if (emailRegex.test(text)) return true;

  // Raw Korean Phone number regex (010-1234-5678 or 01012345678, 02-123-4567, etc.)
  const phoneRegex = /(?:01[016789]|02|0[3-6][1-5])-?\d{3,4}-?\d{4}/;
  if (phoneRegex.test(text)) return true;

  // Resident registration number (주민등록번호 13자리)
  const rrnRegex = /\d{6}-?[1-4]\d{6}/;
  if (rrnRegex.test(text)) return true;

  return false;
}

export function validateSubjectRef(subjectRef: string): boolean {
  if (!subjectRef || subjectRef.trim().length === 0) return false;
  return !containsRawPii(subjectRef);
}
