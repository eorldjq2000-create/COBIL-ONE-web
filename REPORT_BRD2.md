# REPORT — BR-D2 재무·인사 서비스·계정과목: 새 격리 문서 branch_uid 서버 기록

## 1. 파일별 격리 컬렉션 생성 지점 표

| 파일 | 줄 번호 | 격리 컬렉션 | 분기 기준 (actor / source / common) |
|---|---|---|---|
| `src/services/budget/quickExpense.ts` | 132 | `JournalEntries` | actor (`userData.branch_uid` → `actorBranchUid(userData)`) |
| `src/services/finance.service.ts` | 44 | `JournalEntries` | actor (`resolveActorBranchUid(db, cc, uid)` / `actorOrBranch`) |
| `src/services/finance.service.ts` | 114 | `JournalEntries` | actor/source (`source.branch_uid` or `resolveActorBranchUid` / `actorOrBranch`) |
| `src/services/hr.service.ts` | 167 | `JournalEntries` | source/actor (`payload.branch_uid` or `payload.created_by` / `options`) |
| `src/services/hr/payrollJournal.ts` | 121 | `JournalEntries` | source/actor (`existingPayroll.branch_uid` or `uid` / `actorOrBranch`) |
| `src/services/finance/manualLedger.ts` | 114 | `clientReceivables` | actor (`resolveActorBranchUid(db, cc, uid)` / `actorOrBranch`) |
| `src/services/finance/manualLedger.ts` | 168 | `JournalEntries` | actor (`resolveActorBranchUid(db, cc, uid)` / `actorOrBranch`) |
| `src/app/api/dashboard/excel-upload/route.ts` | 146 | `JournalEntries` | actor (`userData.branch_uid` → `actorBranchUid(userData)`) |
| `src/lib/finance/ensureAccount135.ts` | 34 | `Accounts` | common (`COMMON_BRANCH` = '공통') |
| `src/app/api/finance/initial-data/route.ts` | 44 | `Accounts` | common (`COMMON_BRANCH` = '공통') |
| `src/app/api/finance/initial-data/route.ts` | 71 | `Accounts` | common (`COMMON_BRANCH` = '공통') |

## 2. 파일 줄 수 전후 비교 (200줄 래칫 준수)

| 파일 | 변경 전 줄 수 | 변경 후 줄 수 | 비고 (parts 분리 등) |
|---|---|---|---|
| `src/services/budget/quickExpense.ts` | 196 | 196 | 200줄 이하 유지 |
| `src/services/finance.service.ts` | 154 | 168 | 200줄 이하 유지 |
| `src/services/hr.service.ts` | 192 | 197 | 200줄 이하 유지 |
| `src/services/hr/payrollJournal.ts` | 197 | 177 | `payrollJournal.parts.ts` (31줄) 신규 분리 |
| `src/services/finance/manualLedger.ts` | 189 | 181 | `manualLedger.parts.ts` (18줄) 신규 분리 |
| `src/app/api/dashboard/excel-upload/route.ts` | 181 | 182 | 200줄 이하 유지 |
| `src/lib/finance/ensureAccount135.ts` | 62 | 63 | 200줄 이하 유지 |
| `src/app/api/finance/initial-data/route.ts` | 98 | 110 | 200줄 이하 유지 |

## 3. 테스트 목록 (`*.branch.test.ts`)

1. `src/services/budget/quickExpense.branch.test.ts`
   - `(a) 작성자 branch_uid B1 → JournalEntries.branch_uid B1`
   - `(b) 작성자 지점 없음 → JournalEntries.branch_uid HQ`
   - `(c) payload 에 branch_uid 가 오염되어도 actor 기반 branch_uid 유지`
   - `(f) 기존 유효성 검증 실패(거절) 시 쓰기 0`
   - `다른 필드는 그대로 유지되고 맨 끝에 branch_uid 만 추가됨 확인`

2. `src/services/finance.service.branch.test.ts`
   - `createExpense > (a) 작성자 Users branch_uid B1 → JournalEntries.branch_uid B1`
   - `createExpense > (b) 작성자 지점 없음 (HQ)`
   - `createExpense > (c) actorOrBranch 직접 전달 시 그 지점 반영`
   - `createExpense > 필드 보존 확인: 맨 끝에 branch_uid 위치`
   - `createApprovedExpenseAndJournalInTransaction > (a) 작성자 Users branch_uid B1 → JournalEntries.branch_uid B1`
   - `createApprovedExpenseAndJournalInTransaction > (b) 작성자 지점 없음 → HQ`
   - `createApprovedExpenseAndJournalInTransaction > (d) 원천 있는 파생(payload.branch_uid) → 원천 값`
   - `createApprovedExpenseAndJournalInTransaction > 필드 보존 확인: 맨 끝에 branch_uid 위치`

3. `src/services/hr.service.branch.test.ts`
   - `(d) 원천 급여 문서 branch_uid B1 → JournalEntries.branch_uid B1`
   - `(b) 급여 문서 및 작성자 지점 없음 → HQ`
   - `(f) 총지급 0 등 유효성 실패 시 쓰기 0`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`

4. `src/services/hr/payrollJournal.branch.test.ts`
   - `(d) 원천 급여 문서 branch_uid B1 → 지급 전표 branch_uid B1`
   - `(b) 원천 급여 문서 지점 없음 → 작성자 지점/HQ`
   - `(c) updateFields 에 임의의 branch_uid 전달되어도 원천 지점 유지`
   - `(f) 유효성 오류 시 쓰기 0`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`

5. `src/services/finance/manualLedger.branch.test.ts`
   - `(a) 작성자 Users branch_uid B1 → clientReceivables & JournalEntries branch_uid B1`
   - `(b) 작성자 지점 없음 → HQ`
   - `(c) input 에 임의의 branch_uid 전달되어도 actor branch_uid 유지`
   - `(d) actorOrBranch 직접 전달 시 그 지점 반영`
   - `(f) 유효성 오류(음수 금액) 시 쓰기 0`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`

6. `src/app/api/dashboard/excel-upload/route.branch.test.ts`
   - `(a) 작성자 userData branch_uid B1 → JournalEntries.branch_uid B1`
   - `(b) 작성자 지점 없음 → JournalEntries.branch_uid HQ`
   - `(c) row 데이터에 임의의 branch_uid 가 있어도 actor 지점 유지`
   - `(f) 차대변 불일치 시 거절 및 쓰기 0`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`

7. `src/lib/finance/ensureAccount135.branch.test.ts`
   - `(e) 마스터 계정과목 135 생성 시 branch_uid = 공통`
   - `(f) 이미 135 문서가 존재하는 경우 쓰기 0`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`

8. `src/app/api/finance/initial-data/route.branch.test.ts`
   - `(e) 초기 계정과목 시드 시 Accounts 문서들의 branch_uid = 공통 (actor 지점 무관)`
   - `(e) 135 누락 보충 시 135 계정의 branch_uid = 공통`
   - `필드 보존 확인: 맨 끝에 branch_uid 위치`
   - `(f) 이미 모든 계정이 존재할 때 create 0회`

## 4. verify 명령 실행 결과 및 마지막 10줄

- 실행 명령:
  `node scripts/harness/view-inline-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx tsc --noEmit -p tsconfig.strict.json && npx vitest run src/services/budget src/services/finance src/services/hr src/services/finance.service.test.ts src/services/hr.service.test.ts src/app/api/dashboard src/lib/finance src/app/api/finance src/app/api/hr && node scripts/harness/line-guard.mjs && npx eslint --max-warnings 0 src/services/budget/quickExpense.ts src/services/finance.service.ts src/services/hr.service.ts src/services/hr/payrollJournal.ts src/services/finance/manualLedger.ts src/app/api/dashboard/excel-upload/route.ts src/lib/finance/ensureAccount135.ts src/app/api/finance/initial-data/route.ts`
- Exit Code: `0`
- 출력 마지막 10줄:

```
Test Files  167 passed (167)
     Tests  1097 passed (1097)
  Start at  06:05:21
  Duration  45.99s (transform 13.58s, setup 0ms, import 495.95s, tests 6.29s, environment 33ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
