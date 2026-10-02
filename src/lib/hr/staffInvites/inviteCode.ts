import { createHash, randomInt } from 'crypto';

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 12;

export function generateInviteCode(): string {
  const chars: string[] = [];
  const alphabetLength = INVITE_CODE_ALPHABET.length;
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    chars.push(INVITE_CODE_ALPHABET[randomInt(0, alphabetLength)]);
  }
  return chars.join('');
}

export function formatInviteCode(code: string): string {
  const normalized = normalizeInviteCode(code);
  if (normalized.length !== INVITE_CODE_LENGTH) {
    return code.trim().toUpperCase();
  }
  return `${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8, 12)}`;
}

export function normalizeInviteCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

export function hashInviteCode(company_code: string, code: string): string {
  const cleanCompany = company_code.trim().toUpperCase();
  const normalized = normalizeInviteCode(code);
  return createHash('sha256')
    .update(`${cleanCompany}:${normalized}`)
    .digest('hex');
}
