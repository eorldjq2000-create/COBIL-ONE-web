# REPORT_FYC-1: 연말 결산 계산 순수 함수 및 데이터 모델

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/finance/yearClose/types.ts` (90줄): 연말 결산 데이터 모델(FiscalYearStatus, FiscalYearChecklist, FiscalYearDoc, FiscalYearRange, YearClosePreview 및 에러 클래스)
- `src/lib/finance/yearClose/fiscalYearRange.ts` (76줄): 회계연도 시작월 판정 및 12개월 KST 경계 범위 계산 순수 함수
- `src/lib/finance/yearClose/trialBalance.ts` (42줄): 합계잔액시산표(generalLedger / statements 재사용) 및 가지급금/가수금 임시계정 점검
- `src/lib/finance/yearClose/closingEntries.ts` (126줄): 손익대체전표 빌더 (ACCOUNT_CHART.category '수익'/'비용' 기반 판별, 375 이월이익잉여금 대체)
- `src/lib/finance/yearClose/carryforward.ts` (141줄): 차기 회계연도 1/1 기초잔액 이월 전표 빌더 (SEC12 #11 규격 준수: 차대 불일치 자동 흡수 금지 -> FiscalYearUnbalancedError 발생)
- `src/lib/finance/yearClose/checklist.ts` (69줄): 결산 전 점검표 평가 (미승인 전표, 미마감 월, 시산표 균형, 임시계정 잔액)
- `src/lib/finance/yearClose/index.ts` (6줄): 모듈 export
- `src/lib/finance/yearClose/yearClose.test.ts` (125줄): 회계연도 범위 및 손익대체 분개 테스트
- `src/lib/finance/yearClose/yearClose.carryforward.test.ts` (155줄): 기수이월 및 점검표 평가 테스트

## 2. 회계연도 시작월 판정 위치 조사 결과
- `Companies/{company_code}` 문서 또는 `Companies/{company_code}/config/accounting` 문서의 `fiscal_year_start_month` (또는 `fiscalYearStartMonth`) 필드를 우선 조회합니다.
- 설정값이 없거나 유효하지 않은 정수(1~12 이외)인 경우 기본값 1(1월 시작)을 안전하게 적용합니다 (`resolveFiscalYearStartMonth`).

## 3. verify 실제 출력 및 검증 결과
- Vitest (`npx.cmd vitest run src/lib/finance/yearClose`):
  ```
  Test Files  2 passed (2)
       Tests  9 passed (9)
  ```
- ESLint (`npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/finance/yearClose`): exit code 0 (경고 0건)
- Line Guard (`wc -l <= 199`): 모든 파일 155줄 이하로 기준선 통과

## 4. 못 한 항목
- 없음 (SPEC §1, §2, §5의 순수 계산 요구사항 전부 구현 및 검증 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- `src/components/landing-v2/` 및 `src/app/[lang]/portal/account/page.tsx`는 병행 작업 중인 타 모듈(UX-3)의 산출물로, owns 범위 밖이므로 수정하지 않음.
