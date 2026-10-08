# REPORT_BRF2: 서버 조회 API 지점 범위 (재무)

## 1. 작업 번호별 대비 표

| 작업 | 대상 파일 | 변경 내용 | 비고 |
|---|---|---|---|
| F2-1 | `src/app/api/finance/aging/route.ts` | `readBranchSwitch` + `branchScope` 추가, SalesOrders/Collections/JournalEntries 에 `filterByScope` 적용 | 집계 전 메모리 필터링 |
| F2-2 | `src/lib/finance/arAging.ts` | 순수 AR aging 계산 함수 인터페이스 및 로직 호환성 유지 | 변경 불필요 (순수 함수) |
| F2-3 | `src/app/api/finance/statements/route.ts` | `readBranchSwitch` + `branchScope` 추가, rawEntries 에 `branch_uid` 매핑 및 `filterByScope` 적용 | 집계 전 메모리 필터링 |
| F2-4 | `src/lib/finance/statements.ts` | `StatementRawEntry` 인터페이스에 `branch_uid?: unknown` 필드 추가 | 타입 확장 |
| F2-5 | `src/lib/finance/monthlyPnl.ts` | 월별 PnL 계산 함수 호환성 유지 | 변경 불필요 (순수 함수) |
| F2-6 | `src/app/api/finance/journal-entries/route.ts` | GET 핸들러에 `readBranchSwitch` + `branchScope`, `scopeAdminQuery` 및 `filterByScope` 적용 | 쿼리 범위 및 결과 필터링 |
| F2-7 | `src/app/api/finance/ledger/route.ts` | `readBranchSwitch` + `branchScope`, `scope === 'ALL'` 시 기존 호출 시그니처 100% 보존, 아닐 때 `scope` 전달 | 기존 테스트 호환 보장 |
| F2-8 | `src/app/api/finance/ledger/aging/route.ts` | `readBranchSwitch` + `branchScope`, `scope === 'ALL'` 시 기존 호출 보존, 아닐 때 `scope` 전달 | 기존 테스트 호환 보장 |
| F2-9 | `src/app/api/finance/ledger/suggest/route.ts` | `readBranchSwitch` + `branchScope`, `scope === 'ALL'` 시 기존 호출 보존, 아닐 때 `scope` 전달 | 기존 테스트 호환 보장 |
| F2-10 | `src/services/finance/ledgerQuery.ts`<br>`src/services/finance/ledgerQuery.parts.ts` | `scope` 파라미터 수신 및 `filterByScope` 적용, 200줄 가드레일 준수를 위해 타입/파서 분리 | 200줄 이하 유지 |
| F2-11 | `src/services/finance/ledgerAging.ts` | `scope` 파라미터 수신 및 `filterByScope` 적용 | 200줄 이하 유지 |
| F2-12 | `src/services/finance/ledgerSuggest.ts` | `scope` 파라미터 수신 및 `filterByScope` 적용 | 200줄 이하 유지 |
| F2-13 | `src/app/api/ai/advanced/route.ts` | `readBranchSwitch` + `branchScope` 추가, `get_today_sales` 툴에서 `filterByScope` 적용 | AI 도구 범위 격리 |
| F2-14 | `src/app/api/finance/bank/transactions/[id]/candidates/route.ts` | `readBranchSwitch` + `branchScope` 추가, `@/lib/firebaseAdmin` `db` 참조, 후보군에 `filterByScope` 적용 | 은행 전표 매칭 격리 |
| F2-15 | `src/services/finance/bankReconcile.ts` | `JournalLike` 타입에 `branch_uid?: unknown` 필드 추가 | 타입 확장 |

## 2. 줄 수 전후

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 상태 |
|---|---|---|---|
| `src/app/api/finance/aging/route.ts` | 90 | 100 | <= 200 PASS |
| `src/lib/finance/arAging.ts` | 156 | 156 | <= 200 PASS |
| `src/app/api/finance/statements/route.ts` | 99 | 105 | <= 200 PASS |
| `src/lib/finance/statements.ts` | 195 | 196 | <= 200 PASS |
| `src/lib/finance/monthlyPnl.ts` | 91 | 91 | <= 200 PASS |
| `src/app/api/finance/journal-entries/route.ts` | 238 | 254 | 기존 28개 기준선 유지 PASS |
| `src/app/api/finance/ledger/route.ts` | 74 | 83 | <= 200 PASS |
| `src/app/api/finance/ledger/aging/route.ts` | 49 | 56 | <= 200 PASS |
| `src/app/api/finance/ledger/suggest/route.ts` | 56 | 63 | <= 200 PASS |
| `src/services/finance/ledgerQuery.ts` | 195 | 159 | <= 200 PASS |
| `src/services/finance/ledgerQuery.parts.ts` | 신규 | 52 | <= 200 PASS |
| `src/services/finance/ledgerAging.ts` | 135 | 150 | <= 200 PASS |
| `src/services/finance/ledgerSuggest.ts` | 165 | 179 | <= 200 PASS |
| `src/app/api/ai/advanced/route.ts` | 151 | 176 | <= 200 PASS |
| `src/app/api/finance/bank/transactions/[id]/candidates/route.ts` | 51 | 67 | <= 200 PASS |
| `src/services/finance/bankReconcile.ts` | 86 | 86 | <= 200 PASS |

- 200줄 초과 파일 개수: 기준선 28개 유지 (0개 증가)

## 3. 새 인덱스 JSON 조각

```json
{
  "collectionGroup": "JournalEntries",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "branch_uid", "order": "ASCENDING" },
    { "fieldPath": "date", "order": "DESCENDING" }
  ]
}
```

## 4. 테스트 파일 목록 (8개 라우트 전용 격리 테스트)

1. `src/app/api/finance/aging/route.branch.test.ts` (147줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 필드 없음 문서 포함)
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
2. `src/app/api/finance/statements/route.branch.test.ts` (130줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
3. `src/app/api/finance/journal-entries/route.query.branch.test.ts` (140줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
4. `src/app/api/finance/ledger/route.branch.test.ts` (134줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
5. `src/app/api/finance/ledger/aging/route.branch.test.ts` (129줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
6. `src/app/api/finance/ledger/suggest/route.branch.test.ts` (132줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
7. `src/app/api/ai/advanced/route.branch.test.ts` (181줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회
8. `src/app/api/finance/bank/transactions/[id]/candidates/route.branch.test.ts` (133줄) - 4 passed
   - (a) off·지점 직원 → 응답 = 변경 전과 동일
   - (b) on·B1 → B1+공통, 필드 없음 및 B2 제외
   - (c) on·이사·master → 전부 조회
   - (d) Companies 읽기 1회

## 5. verify 실제 출력 (끝 10줄)

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-brf2


 Test Files  138 passed (138)
      Tests  890 passed (890)
   Start at  11:12:40
   Duration  20.07s (transform 8.28s, setup 0ms, import 208.94s, tests 5.32s, environment 24ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
