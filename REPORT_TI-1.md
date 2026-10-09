# REPORT: TI-1 전자세금계산서 순수 함수 및 스키마 정본 (Attempt 2)

## 1. 개요 및 결과
- **상태**: 완료 (전체 게이트 통과, exit code 0)
- **작업 내용**: attempt 2 (opus 적대 검수 권고 및 5대 요구사항) 100% 반영 완료
  - **A. providerState 단조 상태 전이 보장**: 허용 전이 표(`ALLOWED_ISSUE_STATE_TRANSITIONS`, `ALLOWED_NTS_STATUS_TRANSITIONS`) 상수를 최상단에 정의. 확정 상태(`ISSUED`, `CANCELED`)는 `notFound` 등으로 절대 내려가지 않고 보존. `UNKNOWN_REVIEW`는 조회 발견(`ISSUED`) 또는 명시 거부(`FAILED`) 외에 `UNKNOWN`으로 복귀 금지. `nts_status`의 최종 상태(`SUCCESS`, `FAILED`)는 덮어쓰기 금지.
  - **B. issueWindow 공휴일 인자 필수**: `taxIssueWindow`의 3번째 인자 `holidays: readonly string[]`을 필수로 지정하고 호출자(TI-4) 책임 명시 주석 추가.
  - **C. displayState 옛 문서 회귀 0**: `status` 공백 trim 후 판정. `status` 부재 시 옛 화면과 일치하는 빈 표시(`label: ''`, `tone: 'success'`), 기타 레거시 `status`는 옛 색(`tone: 'success'`) 유지.
  - **D. 권고 반영**: `providerInvoice.ts` 작성일 실재 검사(`isValidYmd`, `2026-13-99` 및 `2026-02-30` 거부), `validators.ts` 더미 사업자번호(`1234567890` 및 동일 10자리 반복 숫자) 명시 거부.
  - **E. review2.test.ts 12종 시험 작성**: 12대 항목(ISSUED+notFound 보존, CANCELED+notFound 보존, UNKNOWN_REVIEW 격리/승격/거부, nts SUCCESS 보존, 무작위 500개 단조 불변, 공휴일 누락 타입 에러, 대체공휴일 이월, 옛 문서 회귀 0, 작성일 실재 검사, 더미 사업자번호 거부) 모두 통과 (78/78 passing).

## 2. 옛 문서 화면 문구 근거 파일:행
- `src/app/[lang]/finance/tax-finance/components/TaxFinanceContent.tsx:140-144`
  - `inv.status === 'ISSUE_PENDING' ? 'bg-amber-100 ...' : 'bg-emerald-100 ...'`
  - `{inv.status === 'ISSUE_PENDING' ? t('국세청 미전송(내부 기록)') : inv.status}`
  - status 없을 시 빈칸(`''`), tone은 `emerald`(`success`).
- `src/components/finance/vat/vatLedgerRows.ts:94-100`
  - `rawStatus === 'ISSUE_PENDING' ? '국세청 미전송' : rawStatus === 'SUCCESS' ? '완료' : rawStatus || '-'`
  - status 없을 시 `'-'`.

## 3. 수정 파일 목록 (owns 대조)
모든 수정/생성 파일은 PLAN.md `owns`에 정확히 일치합니다:
- `src/lib/finance/taxInvoice/schema.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/schema.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/issueWindow.ts` (Attempt 2: holidays 필수)
- `src/lib/finance/taxInvoice/issueWindow.test.ts` (Attempt 2: 호출부 갱신)
- `src/lib/finance/taxInvoice/displayState.ts` (Attempt 2: 회귀 0, trim, tone 보존)
- `src/lib/finance/taxInvoice/displayState.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/modification.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/modification.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/providerInvoice.ts` (Attempt 2: 실재 작성일 검증)
- `src/lib/finance/taxInvoice/providerInvoice.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/validators.ts` (Attempt 2: 더미 번호 거부)
- `src/lib/finance/taxInvoice/validators.test.ts` (Attempt 2: 더미 거부 테스트 보강)
- `src/lib/finance/taxInvoice/providerState.ts` (Attempt 2: 단조 상태 전이 표 적용)
- `src/lib/finance/taxInvoice/providerState.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/duplicates.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/duplicates.test.ts` (Attempt 1 유지)
- `src/lib/finance/taxInvoice/review2.test.ts` (Attempt 2 신규: 12종 시험)
- `REPORT_TI-1.md` (Attempt 2 갱신)

## 4. verify 실행 결과 (끝 10줄 및 종료 코드)
- **종료 코드**: `exit code 0`
- **검증 명령 출력 끝 10줄**:
```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-ti-1


 Test Files  9 passed (9)
      Tests  78 passed (78)
   Start at  08:12:04
   Duration  585ms (transform 517ms, setup 0ms, import 1.20s, tests 77ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 범위 밖이라 수정하지 않은 항목
- 없음 (TI-1 attempt 2 요구사항 100% 충족)
