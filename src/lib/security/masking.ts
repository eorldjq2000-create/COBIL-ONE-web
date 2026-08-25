/**
 * 민감 개인정보(PII) 로그 마스킹 및 보안 유틸리티
 */

export function maskResidentNumber(rrn: string): string {
  if (!rrn) return '';
  const clean = rrn.replace(/\s+/g, '');
  return clean.replace(/(\d{6})[-]?(\d{1})\d{6}/, '$1-$2******');
}

export function maskPhoneNumber(phone: string): string {
  if (!phone) return '';
  const clean = phone.replace(/\s+/g, '');
  return clean.replace(/(\d{2,3})[-]?(\d{3,4})[-]?(\d{4})/, '$1-****-$3');
}

export function maskBankAccount(account: string): string {
  if (!account) return '';
  const clean = account.replace(/[\s-]/g, '');
  if (clean.length <= 4) return '****';
  const visiblePrefix = clean.slice(0, 3);
  const visibleSuffix = clean.slice(-2);
  return `${visiblePrefix}-****-${visibleSuffix}`;
}

export function maskEmail(email: string): string {
  if (!email || !email.includes('@')) return '***@***.***';
  const [localPart, domain] = email.split('@');
  if (localPart.length <= 2) {
    return `${localPart}***@${domain}`;
  }
  const visible = localPart.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskCardNumber(card: string): string {
  if (!card) return '';
  const clean = card.replace(/[\s-]/g, '');
  return clean.replace(/(\d{4})(\d{4})(\d{4})(\d{4})/, '$1-****-****-$4');
}
