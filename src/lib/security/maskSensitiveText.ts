/**
 * AI 프롬프트 및 질문 텍스트 내 민감정보(주민등록번호, 카드번호, 계좌번호) 자동 마스킹 유틸리티
 * - 문장 속 모든 발생을 전역 치환
 * - 숫자 앞뒤가 다른 숫자에 붙어 있는 경우(더 긴 숫자열의 일부) 미치환
 * - 전화번호(01x / 0[2-6]x), 날짜(19xx/20xx-mm-dd), 사업자번호(3-2-5)는 계좌번호 패턴에서 제외
 */

function isExcludedAccountPattern(matched: string): boolean {
  // 전화번호: 01x 시작 또는 0[2-6]x 지역번호 (02 포함)
  if (/^(?:01\d|02|0[3-6]\d)-\d{3,4}-\d{4}$/.test(matched)) {
    return true;
  }
  // 날짜: 19xx/20xx-mm-dd
  if (/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(matched)) {
    return true;
  }
  // 사업자번호: 3-2-5
  if (/^\d{3}-\d{2}-\d{5}$/.test(matched)) {
    return true;
  }
  return false;
}

export function maskSensitiveText(text: string): string {
  if (!text || typeof text !== 'string') {
    return text || '';
  }

  let result = text;

  // 1. 주민등록번호: YYMMDD-NXXXXXX 또는 하이픈 없는 13자리(7번째 자리 1~4) → YYMMDD-N******
  result = result.replace(
    /(?<!\d)(\d{6})-?([1-4])\d{6}(?!\d)/g,
    '$1-$2******'
  );

  // 2. 카드번호: 4-4-4-4(구분자 하이픈·공백·없음) 16자리 → 앞 4자리 + -****-****- + 뒤 4자리
  result = result.replace(
    /(?<!\d)(\d{4})[-\s]?(\d{4})[-\s]?(\d{4})[-\s]?(\d{4})(?!\d)/g,
    '$1-****-****-$4'
  );

  // 3. 계좌번호: 하이픈 2개 이상으로 나뉜 숫자 덩어리 2~6/2~6/2~8자리 → 마지막 덩어리만 남기고 앞 덩어리 *
  const accountPattern = /(?<!\d-)(?<!\d)(\d{2,6}(?:-\d{2,6})+)-(\d{2,8})(?!\d)(?!-\d)/g;
  result = result.replace(accountPattern, (fullMatch, front, last) => {
    if (isExcludedAccountPattern(fullMatch)) {
      return fullMatch;
    }
    const maskedFront = front.replace(/\d/g, '*');
    return `${maskedFront}-${last}`;
  });

  return result;
}
