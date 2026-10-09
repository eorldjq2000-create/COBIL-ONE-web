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

// HF-7 이 G3·G5 를 이 배열에 더한다
export const G7_SECTIONS: readonly GuideSection[] = [G1];

export function g1DismissKey(company_code: string): string {
  return `cobil.filing.g1.dismissed.${company_code}`;
}
