/**
 * 민감 개인정보(PII) 로그 마스킹 및 보안 유틸리티
 */

export function maskResidentNumber(rrn: string): string {
  if (!rrn) return '';
  const clean = rrn.replace(/\s+/g, '');
  return clean.replace(/(\d{6})[-]?(\d{1})\d{6}/, '$1-$2******');
}

/**
 * 전화번호 마스킹 유틸리티
 * - 숫자 9~11자리인 경우 뒤 4자리 앞부분을 마스킹 (구분자 무관)
 * - 문자열 안의 모든 전화번호 패턴을 전역 치환
 * - 국제번호(+82) 지원
 * - 숫자 8자리 미만은 원문 유지
 */
export function maskPhoneNumber(phone: string): string {
  if (!phone || typeof phone !== 'string') return '';

  const phonePattern =
    /(^|[^\d])((?:\+82\s*[-.]?\s*(?:\(0\)\s*)?\(?0?(?:2|[3-6]\d|1\d|50\d|70|80)\)?|\(?0(?:2|[3-6]\d|1\d|50\d|70|80)\)?))([\s.-]*)(\d{3,4})([\s.-]*)(\d{4})(?![-.]?\d)/g;

  function maskSingle(
    areaCode: string,
    middle: string,
    last4: string,
    rawMatch: string
  ): string {
    const isIntl = /^\+82/.test(areaCode.trim());
    const cleanAreaCode = areaCode.replace(/\(0\)/g, '').replace(/\D/g, '');
    let areaDigits = cleanAreaCode;
    if (isIntl && areaDigits.startsWith('82')) {
      areaDigits = areaDigits.slice(2);
      if (!areaDigits.startsWith('0')) areaDigits = '0' + areaDigits;
    }

    const prefixLen = areaDigits.length;
    const is050 = areaDigits.startsWith('050');
    const totalDigits = prefixLen + middle.length + last4.length;

    if (is050) {
      if (totalDigits < 11 || totalDigits > 12) {
        return rawMatch;
      }
    } else {
      if (totalDigits < 9 || totalDigits > 11) {
        return rawMatch;
      }
    }

    if (isIntl) {
      const prefix = areaDigits.slice(1);
      return `+82-${prefix}-****-${last4}`;
    }

    return `${areaDigits}-****-${last4}`;
  }

  return phone.replace(
    phonePattern,
    (match, p1, areaCode, _sep1, middle, _sep2, last4) => {
      const masked = maskSingle(areaCode, middle, last4, match.slice(p1.length));
      return p1 + masked;
    }
  );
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
  if (!email || typeof email !== 'string' || !email.includes('@')) return '***@***.***';
  const emailPattern = /([a-zA-Z0-9_.+-]+)@([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)/g;
  if (!emailPattern.test(email)) {
    const [localPart, domain] = email.split('@');
    const visible = localPart.length <= 2 ? localPart : localPart.slice(0, 2);
    return `${visible}***@${domain}`;
  }
  return email.replace(/([a-zA-Z0-9_.+-]+)@([a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+)/g, (_, localPart, domain) => {
    const visible = localPart.length <= 2 ? localPart : localPart.slice(0, 2);
    return `${visible}***@${domain}`;
  });
}

export function maskCardNumber(card: string): string {
  if (!card) return '';
  const clean = card.replace(/[\s-]/g, '');
  return clean.replace(/(\d{4})(\d{4})(\d{4})(\d{4})/, '$1-****-****-$4');
}
