# REPORT: TI-1 전자세금계산서 순수 함수 및 스키마 정본

## 1. 개요 및 결과
- **상태**: 완료 (전체 게이트 통과, exit code 0)
- **작업 내용**: DB 및 외부 의존성이 없는 전자세금계산서 도메인 순수 함수 모듈 및 단위 테스트 8종 전체 구현 완료
  - `schema.ts`: §3-1 기반 상수 enum, zod 스키마, 타입 정본 및 옛 문서 기본값 해석 함수(`readInvoiceFields`)
  - `issueWindow.ts`: D11 기반 발행 기한 판정(`taxIssueWindow`, 익월 10일 주말/공휴일 이월, 과세기간 확정신고 기한 판정)
  - `displayState.ts`: T12 기반 화면 상태 문구 순수 함수(`taxInvoiceDisplayState`, 옛 문서 회귀 0)
  - `modification.ts`: T6 기반 수정세금계산서 6대 사유별 발행 계획 수립(`planModification`)
  - `providerInvoice.ts`: D27 기반 팝빌 전송 형식 변환 및 금액 서버 정밀 검증(`toProviderInvoice`)
  - `validators.ts`: 사업자등록번호(`validateBizNo`, 13자리 주민번호 차단) 및 국세청 승인번호 24자리 정규화(`normalizeApprovalNo`)
  - `providerState.ts`: 공급자 상태 반영 및 전이 순수 함수(`applyProviderState`, D30 UNKNOWN_REVIEW 격리, D36 승인번호 충돌 대사)
  - `duplicates.ts`: D13 기반 중복 발행 후보 판정(`findDuplicateCandidates`, 시험 문서 제외)

## 2. 옛 문서 화면 문구 근거 파일:행
- `src/app/[lang]/finance/tax-finance/components/TaxFinanceContent.tsx:144`
  - `inv.status === 'ISSUE_PENDING' ? t('국세청 미전송(내부 기록)') : inv.status`
- `src/components/finance/vat/vatLedgerRows.ts:98-100`
  - `rawStatus === 'ISSUE_PENDING' ? '국세청 미전송' : rawStatus === 'SUCCESS' ? '완료' : rawStatus || '-'`

## 3. 수정 파일 목록 (owns 대조)
모든 변경 파일은 PLAN.md `owns`에 정확히 부합하며, 기존 파일 수정은 0건입니다.
- `src/lib/finance/taxInvoice/schema.ts` (신규)
- `src/lib/finance/taxInvoice/schema.test.ts` (신규)
- `src/lib/finance/taxInvoice/issueWindow.ts` (신규)
- `src/lib/finance/taxInvoice/issueWindow.test.ts` (신규)
- `src/lib/finance/taxInvoice/displayState.ts` (신규)
- `src/lib/finance/taxInvoice/displayState.test.ts` (신규)
- `src/lib/finance/taxInvoice/modification.ts` (신규, 175줄)
- `src/lib/finance/taxInvoice/modification.test.ts` (신규)
- `src/lib/finance/taxInvoice/providerInvoice.ts` (신규, 173줄)
- `src/lib/finance/taxInvoice/providerInvoice.test.ts` (신규)
- `src/lib/finance/taxInvoice/validators.ts` (신규, 88줄)
- `src/lib/finance/taxInvoice/validators.test.ts` (신규)
- `src/lib/finance/taxInvoice/providerState.ts` (신규, 94줄)
- `src/lib/finance/taxInvoice/providerState.test.ts` (신규)
- `src/lib/finance/taxInvoice/duplicates.ts` (신규, 82줄)
- `src/lib/finance/taxInvoice/duplicates.test.ts` (신규)
- `REPORT_TI-1.md` (신규)

## 4. verify 실행 결과 (끝 10줄 및 종료 코드)
- **종료 코드**: `exit code 0`
- **검증 명령 출력 끝 10줄**:
```
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-ti-1

 Test Files  8 passed (8)
      Tests  65 passed (65)
   Start at  07:52:44
   Duration  471ms (transform 389ms, setup 0ms, import 831ms, tests 57ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 범위 밖이라 수정하지 않은 항목
- 없음 (순수 함수 TI-1 스코프 100% 충족)
