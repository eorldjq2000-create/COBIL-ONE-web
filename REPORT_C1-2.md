# REPORT_C1-2: 계약 계산 순수 함수 구현 보고서

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [x] `src/lib/sales/contracts/contractPlan.ts` (178 lines)
- [x] `src/lib/sales/contracts/contractPlan.test.ts` (185 lines)
- [x] `src/lib/sales/contracts/contractTerminate.ts` (109 lines)
- [x] `src/lib/sales/contracts/contractTerminate.test.ts` (101 lines)
- [x] `src/lib/sales/contracts/contractDisplay.ts` (147 lines)
- [x] `src/lib/sales/contracts/contractDisplay.test.ts` (136 lines)
- [x] `REPORT_C1-2.md`
- owns 밖 수정: 0건 (모든 파일 200줄 이하, BOM 없음)

## 2. 항목별 구현 및 시험 결과
1. **contractPlan.ts (`planContractLines`)**:
   - 부가세 포함 시 `Math.round(unit_price * 10 / 11)` 공급가 환산 및 `rounded` 플래그
   - 날짜 경계 검증 (`todayKst`, `START_IN_PAST`, `INVALID_PERIOD`, 3650일 허용 / 3651일 `PERIOD_TOO_LONG`)
   - 품목 예외 처리 (`ITEM_NOT_REGISTERED`, `DUPLICATE_ITEM`, `NON_POSITIVE_PRICE`, `PRICE_OUT_OF_RANGE`)
   - 겹침 처리 (`OVERLAP_MULTI`, `OVERLAP_CONTRACT`, `OVERLAP_NOT_BEFORE`, `OVERLAP_STARTED_SAME_DAY`, `OVERLAP_SHORTENABLE`)
   - `resume_previous` 39A 규칙: 계약 종료 다음 날부터 이전 단가 재시작 기간 생성, 기간별 rev 연산마다 증가하여 고유 version 부여
   - 결정적 `plan_hash` 생성 (단가표 rev 변경 시 해시 불일치로 `PREVIEW_STALE` 감지)
2. **contractTerminate.ts (`planTermination`)**:
   - 활성 계약(`ACTIVE`) 및 해지일 검증 (`TERMINATE_IN_PAST`, `TERMINATE_AFTER_END`, `INVALID_PERIOD`)
   - 해지일 이전/이후 기간 처리: 시작 전 기간 `DELETE`, 진행 중 기간 `SHORTEN`, 이미 끝난 기간 `ALREADY_ENDED`, 미존재 `MISSING`
   - `resumed_by_contract` 재시작 기간을 해지일 다음 날로 앞당김
3. **contractDisplay.ts (`contractDisplayState`, `contractPrintModel`)**:
   - 계약 라이프사이클 표시 상태 계산: `SCHEDULED`, `ACTIVE_RUNNING`, `EXPIRING` (<=30일 및 종료일 당일), `EXPIRED`, `TERMINATED`
   - PDF 인쇄 모델: 원 단위 정수, `Intl.NumberFormat('ko-KR')` 천 단위 구분 포맷팅, 고정 문구 및 해지일/서명일 반영, 계약 줄 100% 일치

## 3. verify 실행 결과 (exit code: 0)
명령: `node scripts/harness/kst-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/sales/contracts && npx vitest run src/lib/sales && node scripts/harness/line-guard.mjs`

```
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-c1-2

 Test Files  16 passed (16)
      Tests  106 passed (106)
   Start at  16:53:15
   Duration  699ms (transform 969ms, setup 0ms, import 1.54s, tests 203ms, environment 4ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (100% 완료)

## 5. 범위 밖 발견 사항
- 없음
