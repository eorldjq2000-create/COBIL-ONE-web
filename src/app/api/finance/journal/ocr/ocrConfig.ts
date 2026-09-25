import { z } from 'zod';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

export const ocrSchema = z.object({
  document_type: z.enum(['영수증', '세금계산서']).nullable().describe('영수증 또는 세금계산서'),
  business_number: z.string().nullable().describe('사업자등록번호 10자리 (예: 123-45-67890)'),
  company_name: z.string().nullable().describe('상호명 또는 가맹점명'),
  issue_date: z.string().nullable().describe('발행/승인 일자 (YYYY-MM-DD HH:mm:ss, 없으면 YYYY-MM-DD 00:00:00)'),
  supply_amount: z.number().describe('공급가액, 없으면 0'),
  tax_amount: z.number().describe('부가세, 없으면 0'),
  total_amount: z.number().describe('총합계, 없으면 0'),
  account_code: z.string().nullable().describe('추천 계정과목 코드 (예: 811, 812 등 3자리)'),
  account_name: z.string().nullable().describe('추천 계정과목명 (예: 복리후생비)'),
  transaction_type: z.enum(['IN', 'OUT']).describe("입금/통장입금/돈받은내역은 'IN', 일반 영수증/출금/지출은 'OUT'"),
  payment_method: z.enum(['CASH', 'BANK', 'CARD']).nullable().describe("현금/현금영수증은 'CASH', 계좌이체/통장거래는 'BANK', 신용/체크/법인카드는 'CARD'"),
  summary_report: z.string().describe("장부 적요 요약문 (작성 공식: [상호명/은행명] 결제수단 금액원 거래유형 처리건, 예: '[IBK기업은행] 보통예금 100,000원 입금 처리건'. 단, 금액이 0원인 경우 '[상호명] 금액 확인 필요 (검수대기)'로 작성)"),
  reasoning: z.string().describe('분류 사유 (예: 스타벅스 음료 결제 건으로 직원 복지 및 간식비로 판단하여 [811] 복리후생비로 분류함.)')
});

const accountListText = ACCOUNT_CHART.map(
  (acc) => `- [${acc.code}] ${acc.name} (${acc.category})`
).join('\n');

export const systemPrompt = `당신은 한국어 영수증 및 세금계산서의 OCR 텍스트를 분석하여, 불완전한 텍스트를 복원하고 회계 데이터 규격에 맞게 정제하는 전문 AI 회계 분석 에이전트입니다.

[OCR 오탈자 보정 규칙]
1. 라벨 텍스트 복원:
   - 사엽자, 사업지, 사업자등록 -> 사업자등록번호 라벨로 인식
   - 공급가악, 공급가격, 공금 -> 공급가액 라벨로 인식
   - 부과세, 부기세, 세액 -> 부가세 라벨로 인식
   - 승안, 승인번호 -> 승인번호 라벨로 인식
2. 숫자 오인식 교정:
   - 금액/사업자번호 숫자 중간에 영문 O, o가 끼어 있다면 숫자 0으로 일괄 변환 (예: 1O,000 -> 10000)
   - l 또는 I가 숫자 사이에 있는 경우 숫자 1로 치환
3. 포맷 강제:
   - 사업자등록번호: 하이픈(-) 포함 10자리 (XXX-XX-XXXXX)
   - 날짜: YYYY-MM-DD HH:mm:ss (연도가 없으면 올해 기준 적용)
   - 모든 금액: 통화기호(원, ₩) 및 쉼표(,)를 제거한 정수(Integer)

[계정과목 매핑 가이드라인]
문서 내 상호명, 품목, 거래 맥락에 맞춰 아래 목록 중 가장 적합한 계정과목 코드 및 이름을 자동 할당하십시오.
${accountListText}

[수치 검증 및 자동 보정]
- 공급가액 + 부가세 == 총합계 공식을 검증하십시오.
- 만약 부가세가 0원으로 추출되었으나 합계 금액이 존재하는 경우, 일반 과세 거래로 추론하여 합계 / 1.1로 공급가액과 부가세(10%)를 역산하여 보정하십시오.`;
