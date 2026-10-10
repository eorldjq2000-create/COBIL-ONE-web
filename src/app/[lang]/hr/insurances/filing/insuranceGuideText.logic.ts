export interface GuideSection {
  title: string;
  lines: readonly string[];
}

export const G1: GuideSection = {
  title: '직원 주민등록번호 처리 안내',
  lines: [
    '코빌원은 직원 주민등록번호를 저장하지 않습니다(개인정보 보호).',
    '신고 파일을 만들 때만 대상자 주민등록번호(외국인은 외국인등록번호)를 입력하고, 파일을 내려받으면 바로 지워집니다.',
    '준비물: 이번 신고 대상자의 주민등록번호(직원 본인 확인 또는 입사 서류).',
  ],
} as const;

export function g2Text(n: number): { key: string; n: number } | null {
  if (n <= 0) return null;
  return {
    key: '다음 단계에서 주민등록번호 {n}명분을 입력합니다',
    n,
  };
}

export const G3: GuideSection = {
  title: '저장하지 않습니다 · 창을 닫으면 지워집니다 · 이 창은 다른 사람이 보지 않는 곳에서 입력하세요',
  lines: [
    '왜 저장하지 않나요? 개인정보 보호를 위해 주민등록번호(외국인은 외국인등록번호)를 서버나 브라우저에 보관하지 않습니다.',
    '보관 시 암호화·관리 의무와 유출 위험이 생겨, 신고 파일 생성에 필요한 순간에만 입력받고 즉시 파기합니다.',
  ],
} as const;

export const G4 = {
  message: '입력한 주민번호가 지워집니다. 닫을까요?',
  continueText: '계속 입력',
  closeText: '닫기',
} as const;

export const G5_STATIC: GuideSection = {
  title: '신고 파일 내려받기 완료 안내',
  lines: [
    '이 파일에는 주민등록번호(외국인은 외국인등록번호)가 들어 있습니다.',
    '공단 EDI 또는 홈택스에 파일을 올린 뒤에는 이 PC의 내려받기 폴더에서 파일을 지우세요.',
  ],
} as const;

export const G6_ROW_FORMAT = '{row}행 {field} {message}';

export function formatG6RowError(row: number, field: string, message?: string): string {
  const msgPart = message ? ` ${message}` : '';
  return `${row}행 ${field}${msgPart}`.trim();
}

export const G7_SECTIONS: readonly GuideSection[] = [G1, G3, G5_STATIC];

export function g1DismissKey(company_code: string): string {
  return `cobil.filing.g1.dismissed.${company_code}`;
}
