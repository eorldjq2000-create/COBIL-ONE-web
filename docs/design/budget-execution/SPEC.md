# SPEC — 예산 집행률 살리기 (부서 예산 × 전표 실적)

> 짝 문서: PRD.md · FLOW.md · WIREFRAME.md · REVIEW.md. **2026-09-26 사장님 확정안(REVIEW §1) 기준으로 전면 개정.**
> 이전판(지출 문서 `budget_id` + `Budgets.spent` 증감 원장)은 git `f18fb3d6` — REVIEW §4에 대체 사유.

## 0. 현황 (2026-09-26 코드 조사, 읽기 전용)

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 예산 할당 | `POST type:'ALLOCATION'` → `Budgets`에 **자동 ID 새 문서** `{department(자유 문자열), year, total_allocated, spent:0}`. 권한은 이미 `checkWritePermission(canWriteFinance)`(커밋 `b422185b`) | `src/app/api/finance/budget/route.ts:82-113` |
| 예산 조회 GET | `BudgetAllocations`·`BudgetTransactions`를 읽음 — `Budgets`는 안 읽음. 호출 화면 0건. 연도 기본값 `new Date().getFullYear()`(UTC) | `route.ts:18-57` |
| 지출 트랜잭션 POST | `type:'EXPENSE'` → `BudgetTransactions`. 호출 0건(테스트만) | `route.ts:114-127`, `route.test.ts:104` |
| `budget/check` | `Budgets/${deptId}_${yearMonth}`의 `allocated_budget`·`commitment_amount`… 를 읽는 다른 모델, `BudgetAuditLogs`에 씀. **호출 0건** | `src/app/api/finance/budget/check/route.ts:25-77` |
| 예산 화면 훅 | `Budgets` 전체·`Expenses` 전체를 클라이언트 onSnapshot, 부서 칸 `department‖category`, 연도 상태 미사용 | `src/hooks/useBudgetControl.ts:34,40-100` |
| 예산 화면 | 집행률 `Math.min(100, …)`로 초과 숨김 | `src/app/[lang]/finance/budget/components/EnterpriseBudgetContent.tsx:38,90` |
| 전표 스키마 | `JournalEntrySchema`는 `.strip()` — 모르는 필드는 **조용히 버린다**. 상태 enum `DRAFT`·`POSTED`(일괄 승인 라우트는 `APPROVED`·`REJECTED`를 직접 씀) | `src/validators/journalEntry.schema.ts:17-49`, `src/app/api/finance/journal/batch/route.ts:56` |
| 원장 집계 규칙 | 상태 없음 = POSTED, `POSTED`·`APPROVED`만 합산 | `src/components/finance/ledger/useGeneralLedger.ts:118-119` |
| 전표 수정 | 허용 필드만 `set(…, {merge:true})` — 모르는 필드(`department_id`)는 **보존**, `date`는 바뀔 수 있음 | `src/app/api/finance/journal/update/route.ts:43-61,120-125` |
| 계정표 | 비용 19종(801~848 + 952). 8xx 판정은 `category==='비용' && code.startsWith('8')` | `src/lib/finance/accountChart.ts:43-62`, `finance.service.ts:101` |
| 결재 승인 → 지출·전표 | 결재선 있는 마지막 단계·단순 결재 **둘 다** `createApprovedExpenseAndJournalInTransaction` 호출(8xx 차변/253 대변, `status:'POSTED'`, `date = data.date ‖ KST 오늘`, `source:'APPROVAL_EXPENSE'`). 부서 없음 | `src/services/approval/approvalProcessing.ts:292-308,391-406`, `src/services/finance.service.ts:55-148` |
| 결재 기안 | 지출결의서는 1원 이상 정수 필수, 자동전결 무시, 허용 필드 화이트리스트(`date`·`account_code` 포함), 결재선 비면 대표 자동 채움. 멱등은 `idempotency_key` **조회**(트랜잭션 아님) | `src/services/approval/approvalCreation.ts:20-44,69-86,127-172` |
| 결재 API 오류 | 기안 오류는 `error.status`·메시지를 그대로 응답(409면 409) | `src/app/api/approval/approve/route.ts:64-76` |
| 카드 1-클릭 청구 | 실제 동작(소유자·취소·중복 선점·금액 0 거부) → `createApprovalRequest(지출결의서, {date: 카드 사용일, account_code: 가맹점 분류}, uid, {cardTransactionId})` | `src/app/api/finance/cards/claim/route.ts:34-154` |
| 간이지출 | `Expenses`(draft, **date 없음**, `created_by`=이름) + `ApprovalDocs`(결재함이 안 읽음) → 영원히 대기. 영수증·계정·멱등키 없음 | `src/app/api/finance/quick-expense/route.ts:24-56`, `src/hooks/useQuickExpenseSubmit.ts:10-30`, `src/components/mobile/modals/MobileQuickExpenseModal.tsx` |
| 지출 수동 등록 | `POST /api/finance/expenses` — **권한 검사 없음**(로그인만), 전표 안 만듦, `amount` 하한 없음. 삭제는 본인 또는 master/admin | `src/app/api/finance/expenses/route.ts:6-71`, `src/validators/finance.schema.ts:3-11`, `finance.service.ts:11-50,153-170` |
| 부서 | `Departments/{id}` `{dept_name, branch, head_uid, executive_uid, member_uids, allowed_modules}`; 소속은 `Users.dept_ids[]`(옛 `dept_id` 흡수) | `src/app/api/hr/departments/createUpdateDept.ts:55-81`, `serverPermissions.ts:33` |
| 서버 권한 | `checkWritePermission` → `evaluateEffectivePermission`(master/admin → 개인 → 부서 허용 모듈 → 직급 매트릭스). 레거시 매트릭스엔 `canViewFinance` 키가 없어 **서버 판정에선 기본 거부** | `src/utils/permissions/serverPermissions.ts:86-158`, `clientPermissions.ts:10-24` |
| 알림 | `NotificationTriggerService.sendNotification(cc, {title, message, type, recipients?})`, 트랜잭션 선택 | `src/services/notification-trigger.service.ts:16-31` |
| 업로드 | R2 서명 URL, 공개 주소 `${R2_PUBLIC_DOMAIN}/uploads/${company_code}/…` | `src/app/api/assets/upload-url/route.ts:40-48`, `src/components/common/R2Uploader.tsx` |
| 규칙 | `JournalEntries` 쓰기 금지·목록 limit ≤ 100(클라), `Settings`·`Departments` 회사원 읽기, `Budgets` 읽기 level≥7 | `firestore.rules:321-332,528-532,589-591` |
| 도구 | `toKstDateString` `toKstYearMonth` `src/lib/kst.ts:35,63`, `isHqBranch` `src/lib/branch/isHqBranch.ts:8`, `logWORMEvent` `src/lib/audit/wormLogger.ts` | |
| 실데이터 | `Expenses`·`BudgetAllocations`·`BudgetTransactions` 전 회사 0건(사장님 조사 2026-09-26) | REVIEW §5 |
| 파일 크기(line-guard 기준 = 줄바꿈+1) | `approvalCreation.ts` 190, `useApprovalFormSubmit.ts` 192, `approvalProcessing.test.ts` 200, `finance.service.ts` 172 — **200 초과로 넘어가면 래칫 실패** | `scripts/harness/line-guard.mjs:41-45` |

**모름(추측 금지)**: 옛 형식 `Budgets` 문서(자동 ID, `dept_id` 없음) 건수 — 사장님 조사 항목에 없었다. 설계는 있든 없든 동작한다(§5-2 흡수). 배치 1 착수 때 한 줄 조회로 REVIEW §5에 덧붙인다.

## 1. 데이터 모델

### 1-1. 예산 `Companies/{cc}/Budgets/{year}_{dept_id}` — 기존 컬렉션, 결정적 ID
```ts
{
  year: string;              // 'YYYY'
  dept_id: string;           // Departments 문서 ID 또는 'COMMON'(전사 공통)
  department: string;        // 표시 이름 사본('영업부' | '전사 공통')
  branch: string | null;     // 부서 지점 사본(COMMON = null)
  total_allocated: number;   // 정수 ≥ 0. 0 = 한도 미설정(집행률 null, 차단 없음)
  block_from_pct: number | null;   // 부서 합계 차단 기준(50~300). null = 차단 안 함
  account_limits: {          // 선택. 키 = 통제 계정 코드
    [code: string]: { amount: number /*≥1*/; period: 'MONTH' | 'YEAR'; block_from_pct: number | null }
  };
  created_at, created_by, updated_at, updated_by
  // 옛 문서만: spent(무시), superseded_by(흡수된 경우 새 문서 ID)
}
```
- `spent`는 더 쓰지도 읽지도 않는다. 실적은 §2에서 전표로 계산한다(캐시 없음 → 드리프트 없음).
- 옛 문서(자동 ID·`dept_id` 없음·`superseded_by` 없음)는 GET에 `legacy:true` 라인으로 보이고 실적은 0(전표에 붙을 부서 키가 없다). 같은 연도·같은 이름 부서로 할당하면 흡수된다(§5-2).
- 라인 삭제 API는 없다(한도 0).

### 1-2. 전표 `Companies/{cc}/JournalEntries/{id}` — 필드 추가
| 필드 | 타입 | 뜻 |
|---|---|---|
| `department_id` | `string｜null` | 실적이 묶일 부서(`Departments` ID 또는 `'COMMON'`). 없거나 null = 미배정 |
| `post_review` | `'PENDING'｜'DONE'｜null` | 간이지출 바로 등록분의 재무 사후 검토 상태 |
| `post_reviewed_by`, `post_reviewed_at` | uid, ISO | 검토 표시 때만 |
| `department_assigned_by`, `department_assigned_at` | uid, ISO | 재무가 옮긴 경우만 |
- `JournalEntrySchema`(서버)에 `department_id`·`post_review` 추가 — 안 하면 `.strip()`이 지운다. `ClientJournalEntrySchema`에는 **넣지 않는다**(클라가 임의 부서를 박지 못하게; 부서는 서버 경로·재배정 API로만).
- 지출 전표의 `date` = 증빙일·카드 사용일(발생주의). 전표 수정으로 `date`가 바뀌면 실적 연도·월도 따라 바뀐다(계산값이라 자동).
- 무효 처리: 연결된 지출 삭제 시 전표 `status:'VOID'`(+`voided_by`, `voided_at`) — 원장·예산 모두 `POSTED`/`APPROVED`만 세므로 빠진다. 전표를 지우지 않는다.

### 1-3. 결재 문서 `Companies/{cc}/Approvals/{id}` (지출결의서) — 필드 추가(서버가 기안 때 확정)
| 필드 | 뜻 |
|---|---|
| `department_id: string｜null` | §3 규칙으로 확정. 최종 승인 때 전표로 복사 |
| `date: 'YYYY-MM-DD'` | 증빙일(기존 필드, 이제 서버가 정규화: 없으면 KST 오늘) |
| `budget_check` | `{ line_id: string｜null, level: 'NONE'｜'NOTIFY'｜'WARN'｜'BLOCK_BYPASSED', scope: 'DEPARTMENT'｜'ACCOUNT'｜null, projected_pct: number｜null, bypass_reason?: 'ALREADY_SPENT'｜'OWNER_REQUEST', checked_at }` — 기안 시점 스냅샷(결재자 참고용, 판정 근거 아님) |
| `budget_override` | 차단을 대표 승인으로 넘긴 경우만 `{ scope, projected_pct, block_from_pct, requested_at }`. 이때 결재선 마지막 단계 = 대표 |

### 1-4. 예산 설정 `Companies/{cc}/Settings/budget_policy` — 신규 문서(규칙상 회사원 읽기 가능, 쓰기는 API만)
```ts
{ controlled_accounts: string[];                       // 통제(예산) 계정 코드
  quick_expense: { single_max: number; monthly_max: number };   // 원, 0 이상
  updated_at, updated_by }
```
- 문서가 없으면 기본값: `controlled_accounts = ['811','812','813','814','815','820','822','826','830','831','833','848']`, `quick_expense = { single_max: 50000, monthly_max: 300000 }`. 기본 제외 = 801·806·817·818·819(사장님 확정) + 835 대손상각비(클로드 판단: 비현금 추정 비용). 8xx가 아닌 952는 실적 표에도 안 나온다.
- 상수는 `src/lib/finance/budgetControl.ts`의 `DEFAULT_BUDGET_POLICY` 한 곳.

### 1-5. 간이지출 월 누계 `Companies/{cc}/QuickExpenseCounters/{uid}_{YYYY-MM}` — 신규
`{ total: number, updated_at }`. 키의 월 = **등록일(KST) 월** — 사용일로 잡으면 날짜를 앞당겨 지난달 한도를 쓸 수 있다. 결재 없이 바로 등록된 금액만 더한다. 클라 접근 없음(규칙 추가 불필요 — 매치 없는 경로는 거부).

### 1-6. 지출 `Companies/{cc}/Expenses/{id}` — 필드 추가
- `journal_id: string｜null` — 같은 트랜잭션에서 만든 전표. 삭제 때 이 전표를 VOID. 부서·예산 필드는 **두지 않는다**(실적은 전표만 본다 — 두 곳에 두면 어긋난다).

### 1-7. 제거
- `BudgetAllocations`·`BudgetTransactions` 읽기(GET), `type:'EXPENSE'` 쓰기, `budget/check` 라우트(+`BudgetAuditLogs` 쓰기). 근거: 전 회사 0건(사장님 조사) + 호출 0건.
- `src/lib/finance/budgetEngine.ts`(호출 0건, 옛 ID 규칙)는 이번 배치에서 **건드리지 않는다** — `finance.test.ts`가 import한다. 정리는 별건(REVIEW R9).

## 2. 집계 규칙 (순수 함수, `src/lib/finance/budgetControl.ts`)

- **세는 상태**: `status` 없음·`POSTED`·`APPROVED` → 실적. `DRAFT` → 대기(pending). 그 외(`REJECTED`·`VOID`) → 무시. 원장과 같다.
- **전표 한 건의 계정별 금액**: `lines` 중 `account_code`가 8xx이고 `findAccount(code)?.category==='비용'`인 줄의 `debit − credit`(취소·환입 전표는 음수로 상계). `lines` 없는 옛 전표는 무시.
- **묶는 키**: 연도 = `date.slice(0,4)`, 월 = `date.slice(0,7)`, 부서 = `department_id ?? null`.
- **라인 실적** `actual` = 그 (연도, 부서)의 **통제 계정** 합. `pending` = 같은 범위의 DRAFT 합. 제외 계정은 `accounts[]`에 `controlled:false`로 보이되 `actual` 분자에 안 들어간다.
- **집행률** `rate = total_allocated > 0 ? floor(actual × 1000 / total_allocated) / 10 : null` (소수 1자리 내림, 100 넘으면 그대로).
- **계정 한도 사용액**: `period:'MONTH'` → 기준 월(GET `month`, 기안 판정은 증빙일의 월) 합, `'YEAR'` → 연 합. 한도가 걸린 계정이 통제 해제되면 한도는 무시하고 화면에 "통제 해제됨".
- **단계** `levelOf(pct, blockFromPct)`: `pct ≥ blockFromPct`(설정 시) → `BLOCK`, `≥ 100` → `WARN`, `≥ 80` → `NOTIFY`, 그 외 `NONE`. 80·100은 상수(`BUDGET_NOTIFY_PCT`, `BUDGET_WARN_PCT`).
- **미배정** (재무 범위만): **통제 계정** 순액이 있는 전표 중(급여 등 제외 계정의 미배정은 표의 "미배정" 열에만 보이고 카드·목록 건수에는 안 넣는다 — 급여 전표 수십 건이 옮길 목록을 덮지 않게)
  - `department_id` 없음 → `NO_DEPARTMENT`
  - 부서 ID가 `Departments`에도 없고 `'COMMON'`도 아님 → `UNKNOWN_DEPARTMENT`(삭제된 부서)
  - 부서는 있는데 그 연도 `Budgets/{year}_{dept}`가 없음 → `NO_BUDGET_FOR_YEAR`(Q9)
  - 사유는 **읽을 때 계산**한다(저장 안 함). 나중에 그 연도 예산을 만들면 자동으로 그 라인 실적이 된다.
  - 미배정은 전사 집행률 분자에 넣지 않는다(대응하는 한도가 없다). 화면 문구로 알린다.
- **전사 합계**: 라인들의 `total_allocated`·`actual` 합과 같은 식의 `rate`.

### 2-1. 기안 판정 `evaluateRequest({ line, policy, deptJournals, accountCode, date, amount })`
- `line` 없음(그 연도 예산 없음) → `{ level:'NONE', scope:null, line_id:null }`(막을 한도가 없다 — 승인 후 미배정 `NO_BUDGET_FOR_YEAR`).
- 계정이 통제 계정이 아니면 → `NONE`(급여 등은 경고·차단 대상 아님).
- 부서 판정: `pct = (actual + amount) / total_allocated × 100`, 계정 한도 판정: `(사용액 + amount) / limit.amount × 100`. 두 결과 중 **더 높은 단계**를 쓰고 그 `scope`를 남긴다.

## 3. 부서 결정 규칙 (`resolveDepartment`, 순수 함수)

입력: 사용자 소속 `deptIds`(`Users.dept_ids` ∪ 옛 `dept_id`, 실존 부서만), 요청값 `requested?`, `isFinanceWriter`(서버 `canWriteFinance`), 경로 `kind: 'REQUEST'｜'QUICK'｜'CARD'｜'FINANCE'`.

| 상황 | 결과 |
|---|---|
| `requested` 있음 · 재무 쓰기 권한 | 실존 부서 또는 `'COMMON'`이면 그 값, 아니면 404 `DEPT_NOT_FOUND` |
| `requested` 있음 · 일반 | `deptIds`에 있으면 그 값, 아니면 403 `DEPARTMENT_NOT_ALLOWED`(`'COMMON'`도 거부 — 부서 차단을 피해 공통으로 돌리는 것 방지) |
| 없음 · 소속 1개 | 그 부서 |
| 없음 · 소속 0개 | `null`(미배정 `NO_DEPARTMENT`) |
| 없음 · 소속 2개 이상 · `REQUEST`/`QUICK` | 400 `DEPARTMENT_REQUIRED`(화면이 고르게 함 — Q7 "고른다") |
| 없음 · 소속 2개 이상 · `CARD` | `null` — 1-클릭이라 고를 칸이 없고 이미 쓴 돈이라 막지 않는다. 재무가 미배정에서 옮긴다 |
| `FINANCE`(재무 직접 등록) | `requested ?? null` |

## 4. 트랜잭션·멱등 (firebase-admin `runTransaction`, **모든 get이 첫 쓰기보다 먼저**)

| 경로 | 트랜잭션 전 읽기 | 트랜잭션 읽기(순서대로) | 쓰기 | 멱등 근거 |
|---|---|---|---|---|
| 할당 `ALLOCATION` | 권한, `budget_policy`(계정 한도 검증) | `Departments/{dept}`(COMMON 제외) → `Budgets/{year}_{dept}` → (없으면) `Budgets where year==Y`(옛 문서 흡수 후보) | 라인 set/merge, (흡수 시) 옛 문서 `superseded_by` | 설정형(값 = 요청값). 같은 요청 재전송 → 같은 결과, 문서 1개 |
| 예산 설정 PUT | 권한 | `Settings/budget_policy` | set | 설정형 |
| 재배정 `ASSIGN` | 권한·범위 | `getAll(journals ≤100)` → `Departments/{target}`(COMMON·null 제외) | 전표 N건 `department_id` | 상태 설정형. 이미 그 부서면 건너뜀(`skipped_same`) |
| 사후 검토 `MARK_REVIEWED` | 권한·범위 | `getAll(journals)` | `post_review:'DONE'` | 상태 설정형 |
| 지출결의서 기안 | `Users/{uid}`, `Departments`, `budget_policy`, `Budgets/{y}_{d}`, `JournalEntries where department_id==d` | (트랜잭션 없음 — 기존 `add()`) | 결재 문서 1건 | 기존 `idempotency_key` 조회(`approvalCreation.ts:38-44`). 판정은 **참고용 사전 검사**라 트랜잭션으로 묶지 않는다(최종 승인은 어차피 안 막음) |
| 결재 최종 승인 | — | 기존 읽기 그대로(결재 문서·정책·결재권자·휴가 잔여). **예산 읽기 추가 없음** | 기존 쓰기 + 전표에 `department_id`, 지출에 `journal_id` | 기존 상태 전이(`approvalProcessing.ts:157-159`) — 두 번째 승인은 "이미 처리" |
| 결재 승인 후 알림 | 커밋 **뒤** 별도(§7) | — | `Notifications` | 문턱을 "처음 넘은" 1회만. 실패는 삼킨다(승인 유지) |
| 재무 직접 등록 `createExpense` | 권한, `resolveDepartment` | `System_Idempotency_Logs/{key}` → (부서 있으면) `Departments/{d}` | 지출 · 전표(`source:'EXPENSE_CALENDAR'`) · 멱등 로그 | 기존 409(`finance.service.ts:18-21`) |
| 지출 삭제 | 권한 | 지출 → (`journal_id` 있으면) 전표 | 지출 삭제 · 전표 `VOID` | 없는 지출 404, 이미 VOID면 전표 쓰기 생략 |
| 간이지출 | 권한(로그인), `budget_policy`, `resolveDepartment`, 영수증 검증 | `System_Idempotency_Logs/quick-{key}` → `QuickExpenseCounters/{uid}_{YYYY-MM}` | **바로 등록**: 지출 · 전표(`post_review:'PENDING'`) · 누계 · 멱등 로그 / **결재 전환**: 트랜잭션 쓰기 0회 → 커밋 뒤 `createApprovalRequest(…, {alreadySpent:true})` | 로그 있으면 저장된 결과를 200 `{duplicate:true}`로 돌려주고 쓰기 0회. 결재 전환은 `idempotency_key: 'quick-'+key`(기존 조회 멱등) |

- 트랜잭션 목 테스트는 get/set/update 호출 순서를 기록해 **쓰기 뒤 get이 오면 실패**시킨다(§8).
- 쓰기 건수 상한: 재배정 100 + 멱등/감사 < 500.
- 날짜: 기본 연도 `toKstDateString().slice(0,4)`, 증빙일 기본값 `toKstDateString()`, 간이지출 누계 월 `toKstYearMonth()`, 실적 연도·월은 전표 `date` 문자열에서 자른다(시간대 변환 없음). `new Date().getFullYear()`·`toISOString().split('T')` 금지(kst-guard).

## 5. API (전부 `verifyUser` → 회사코드는 토큰 사용자 문서에서. zod: `src/validators/budget.schema.ts`)

공통 zod 부품:
```ts
const Year = z.string().regex(/^\d{4}$/).refine(y => +y >= 2000 && +y <= 2100);
const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(s => { const d = new Date(`${s}T00:00:00Z`); return !isNaN(+d) && d.toISOString().slice(0,10) === s; }); // 2026-02-30 거부
const DocId = z.string().min(1).max(128).regex(/^[^/]+$/).refine(s => s !== '.' && s !== '..'); // 경로 주입 차단
const DeptKey = z.union([z.literal('COMMON'), DocId]);
const Won = z.number().int().min(0).max(1_000_000_000_000);
const BlockPct = z.number().int().min(50).max(300);
const ExpenseAccount = z.string().regex(/^8\d{2}$/).refine(c => findAccount(c)?.category === '비용');
const IdemKey = z.string().uuid();
```
오류 본문 `{ error: 고정 문구, code }`. 원본 예외 메시지는 싣지 않는다(error-leak 게이트). 500은 `apiError`로 마스킹.

### 5-0. 보기 범위 `resolveViewScope(uid, userData, departments, db)` (`src/services/budget/budgetActuals.ts`)
1. `getEffectivePermissionBreakdownBatch(uid, cc, ['canViewFinance','canWriteFinance'], db)`(한 번의 컨텍스트 조회) → 둘 중 하나면 **재무**. master/admin은 여기서 참.
2. 재무인데 `!isHqBranch(userData.branch) && !userData.custom_permissions?.canViewAllBranches` → **지점 재무**: `branch`가 같은 부서만, 미배정은 전표 `branch`가 같은 것만, `COMMON` 라인은 안 보임(코빌원 공통 규칙 §4 RBAC).
3. 재무가 아니면 `executive_uid == uid`인 부서 ∪ `head_uid == uid`인 부서. 비었으면 403 `FORBIDDEN`.
4. 반환 `{ kind:'ALL'｜'BRANCH'｜'DEPTS', deptIds:Set|null, branch?:string, canWrite:boolean }`. 부서 목록은 `Departments` 전체를 한 번 읽어 메모리에서 거른다(회사당 수십 개).

### 5-1. `GET /api/finance/budget?year=YYYY&month=YYYY-MM` — 예산 화면 한 번에
- zod `{ year: Year.optional(), month: YearMonth.optional() }` → 기본 KST 올해, `month` 기본 = (올해면 KST 이번 달, 아니면 `${year}-12`), `month.slice(0,4) !== year`면 400.
- 권한: §5-0. 403이면 쓰기·읽기 더 없음.
- 읽기: `Budgets where year==Y`, `Departments` 전체, `budget_policy`, `JournalEntries where date >= 'Y-01-01' and date <= 'Y-12-31'` `.select('date','status','lines','department_id','branch','post_review')`(단일 필드 범위 — 복합 인덱스 불필요).
- 응답:
```ts
{ year, month, scope: 'ALL'|'BRANCH'|'DEPTS', can_write: boolean,
  controlled_accounts: string[],
  lines: [{ id, dept_id: string|null, department, branch: string|null, legacy: boolean,
            total_allocated, block_from_pct: number|null, actual, pending, rate: number|null,
            level: 'NONE'|'NOTIFY'|'WARN'|'BLOCK',
            accounts: [{ code, name, controlled: boolean, actual, pending,
                         limit: { amount, period, block_from_pct, used, rate, level, inactive: boolean } | null }] }],
  unassigned: { amount, count, by_reason: { NO_DEPARTMENT, UNKNOWN_DEPARTMENT, NO_BUDGET_FOR_YEAR },
                by_department: [{ dept_id, department, amount }] } | null,   // 재무만
  post_review_count: number | null,                                          // 재무만
  totals: { total_allocated, actual, pending, rate: number|null } }
```
- `ponytail:` 한 해 전표를 통째로 읽는다. 회사당 연 수천 건까지 문제없음. 느려지면 `BudgetRollups/{year}`(월 × 부서 × 계정 합계)를 전표 쓰기 경로에서 갱신하는 쪽으로.

### 5-2. `POST /api/finance/budget` — 할당(설정형 upsert)
- 권한: `checkWritePermission(uid, cc, 'canWriteFinance', db)` — 없으면 403·쓰기 0회. 지점 재무는 자기 지점 부서만(아니면 403).
- zod:
```ts
z.object({ type: z.literal('ALLOCATION'), year: Year, dept_id: DeptKey, total_allocated: Won,
  block_from_pct: BlockPct.nullable().default(null),
  account_limits: z.record(ExpenseAccount, z.object({ amount: Won.min(1), period: z.enum(['MONTH','YEAR']),
                    block_from_pct: BlockPct.nullable().default(null) }).strict())
    .refine(r => Object.keys(r).length <= 30).default({}) }).strict()
```
- 추가 검증: `account_limits`의 계정이 현재 `controlled_accounts`에 없으면 400 `ACCOUNT_NOT_CONTROLLED`. `dept_id !== 'COMMON'`인데 부서 없음 → 404 `DEPT_NOT_FOUND`.
- 트랜잭션(§4): 결정적 문서 있으면 한도·차단·계정 한도 **전체 교체** → 없으면 같은 연도 옛 문서 중 `dept_id` 없고 `superseded_by` 없고 `department.trim() === dept_name`인 가장 오래된 1개를 흡수(새 문서 생성 + 옛 문서 `superseded_by`) → 그것도 없으면 새로 만든다.
- 응답 `{ id, created: boolean, adopted: string|null }`. 커밋 뒤 WORM 1건(`BUDGET_ALLOCATION`, before/after).
- `type:'EXPENSE'` 및 그 밖의 `type` → 400 `INVALID_INPUT`(zod literal).

### 5-3. `GET·PUT /api/finance/budget/policy` — 예산 설정 + 폼 문맥(신규)
- **GET**: 로그인한 회사원 전원. 응답
```ts
{ policy: { controlled_accounts, quick_expense: { single_max, monthly_max }, is_default: boolean },
  me: { departments: [{ id, name, branch }],   // 고를 수 있는 부서
        can_choose_any: boolean,                // 재무 쓰기 권한 → 전 부서(지점 재무는 자기 지점) + 전사 공통
        suggested_id: string|null } }          // 소속 1개면 그 부서
```
  - 간이지출·지출결의서 폼과 할당 모달이 모두 이것만 부른다(부서 규칙을 서버 한 곳에 둔다).
- **PUT**: `canWriteFinance`. zod
```ts
z.object({ controlled_accounts: z.array(ExpenseAccount).max(30).refine(a => new Set(a).size === a.length),
           quick_expense: z.object({ single_max: Won, monthly_max: Won }).strict() }).strict()
```
  - 통제를 끈 계정에 걸린 계정 한도는 지우지 않는다(다시 켜면 살아남). 화면은 `inactive:true`로 회색.
  - 커밋 뒤 WORM 1건(`BUDGET_POLICY`).

### 5-4. `GET·POST /api/finance/budget/entries` — 전표 목록·재배정·사후 검토(신규)
- **GET** zod `{ year: Year, department_id: DeptKey.optional(), unassigned: z.literal('1').optional(), post_review: z.literal('1').optional(), pending: z.literal('1').optional() }` + 정확히 하나의 필터(refine).
  - `department_id`: 범위 안의 부서만(아니면 403). `unassigned`·`post_review`·`pending`: 재무만.
  - 읽기: `department_id` → `JournalEntries where department_id == d`(연도는 메모리 필터), `post_review` → `where post_review == 'PENDING'`, 나머지 → 연도 `date` 범위. 모두 단일 필드.
  - `unassigned` 목록은 §2 미배정 정의와 같은 범위(통제 계정 줄만). `department_id`·`pending`·`post_review` 목록은 모든 8xx 줄.
  - 응답 행 `{ journal_id, date, description, source, status, account_code, account_name, amount /*8xx 순액*/, department_id, reason?: 'NO_DEPARTMENT'|'UNKNOWN_DEPARTMENT'|'NO_BUDGET_FOR_YEAR', receipt_url?, created_by }` — 8xx 줄이 여러 개면 계정별로 행을 나눈다. 최대 200행, 넘으면 `truncated:true`.
- **POST** 재무 쓰기 권한만. zod
```ts
z.discriminatedUnion('action', [
  z.object({ action: z.literal('ASSIGN'), journal_ids: z.array(DocId).min(1).max(100).refine(uniq),
             department_id: DeptKey.nullable() }).strict(),
  z.object({ action: z.literal('MARK_REVIEWED'), journal_ids: z.array(DocId).min(1).max(100).refine(uniq) }).strict() ])
```
  - 전부 아니면 전무: 전표 하나라도 없거나, 8xx 줄이 없거나, `VOID`/`REJECTED`거나, 지점 재무의 범위 밖이면 400 `ENTRY_NOT_ASSIGNABLE`(문제 ID 목록 포함)·쓰기 0회.
  - `ASSIGN` 응답 `{ moved, skipped_same }`, `MARK_REVIEWED` 응답 `{ reviewed }`. 커밋 뒤 WORM 1건(`BUDGET_ASSIGN`/`BUDGET_POST_REVIEW`, 건수·대상).
  - "다른 부서 예산으로 옮기기"는 이 API뿐(Q7).

### 5-5. `POST /api/finance/quick-expense` — 간이지출(재작성, 로직은 `src/services/budget/quickExpense.ts`)
- zod
```ts
z.object({ idempotency_key: IdemKey, amount: z.number().int().min(1).max(100_000_000),
           memo: z.string().trim().max(200).default(''), receipt_url: z.string().url().max(500),
           account_code: ExpenseAccount.default('848'), date: IsoDate.optional(),
           department_id: DeptKey.optional() }).strict()
```
- 영수증: `receipt_url`이 `${R2_PUBLIC_DOMAIN}/uploads/${company_code}/`로 시작하지 않으면 400 `RECEIPT_INVALID`(남의 회사·외부 URL 차단). `R2_PUBLIC_DOMAIN`은 업로드 라우트와 같은 값·같은 기본값을 공용 상수로.
- 부서: `resolveDepartment(kind:'QUICK')`. 사용일 기본 KST 오늘, 오늘보다 뒤면 400 `INVALID_DATE`(이미 쓴 돈).
- 판정(트랜잭션 안): `direct = amount ≤ single_max && (누계 + amount) ≤ monthly_max`. 기준이 0이면 `direct`는 항상 거짓.
- 바로 등록: 지출 `{title:'[간이지출] '+memo, category:'간이지출', amount, date, branch, memo, receipt_url, status:'APPROVED', journal_id, created_by: uid}` + 전표(`buildExpenseJournal`, `source:'QUICK_EXPENSE'`, `post_review:'PENDING'`, `receipt_url`, `department_id`) + 누계 + 멱등 로그 `{ mode:'DIRECT', expense_id, journal_id }`. 커밋 뒤 §7 알림.
- 결재 전환: `createApprovalRequest(cc, { doc_type:'지출결의서', title:'[간이지출] ' + 이름 + ' - ' + 금액.toLocaleString('ko-KR') + '원', amount, reason: memo, attached_file_url: receipt_url, account_code, date, department_id, idempotency_key: 'quick-' + key }, uid, { alreadySpent: true })`. 차단되지 않는다(§5-6).
- 응답 `{ success, mode: 'DIRECT'|'APPROVAL', expense_id?, journal_id?, approval_id?, budget: { level, scope, projected_pct } , duplicate?: true }`. 기존 클라는 `res.ok`만 본다(`useQuickExpenseSubmit.ts:23`).
- 통화 표기는 "원"(₩ 금지 — MY-DB ui 규칙).

### 5-6. 기존 경로 변경
| 경로 | 변경 |
|---|---|
| 결재 기안 `createApprovalRequest` (지출결의서만) | 결재선 검증 루프 뒤·대표 자동 채움 앞에서 `prepareExpenseBudget(db, cc, requesterUid, payload, { alreadySpent })` 1회 호출(`src/services/budget/expenseBudgetGate.ts`). `alreadySpent = Boolean(options.cardTransactionId ‖ options.alreadySpent)`. 반환값으로 `department_id`·정규화 `date`·`budget_check`·(차단 해제 시) `budget_override` 저장, 필요하면 대표 단계 추가. `CreateApprovalOptions`에 `alreadySpent?: boolean`. 반환에 `budget_check` 추가(승인 라우트가 `...result`로 그대로 응답 — `approve/route.ts:35`). **증분 ≤ 10줄**(190 → 200 이하 유지) |
| 기안 판정 상세 | ① 날짜: `payload.date`가 `IsoDate`면 그 값, 없으면 KST 오늘, 형식 오류 400 `INVALID_DATE`. ② 부서: `resolveDepartment(kind: cardTransactionId ? 'CARD' : alreadySpent ? 'QUICK' : 'REQUEST')`. ③ 판정: §2-1. ④ `BLOCK`인데 `alreadySpent` → `BLOCK_BYPASSED`(`ALREADY_SPENT`), 기안자가 대표(`rank==='대표'`) 또는 master → `BLOCK_BYPASSED`(`OWNER_REQUEST`). ⑤ 그 밖의 `BLOCK`: `payload.budget_override_request !== true`면 **409**, 메시지 = 고정 문구 + 수치(예: "예산 차단: 영업부 접대비 월 한도 112.0%(차단 110%). 대표 승인 요청으로 상신할 수 있습니다."). 기안 생성에서 409는 이것 하나뿐으로 유지(클라가 409 = 예산 차단으로 읽는다). ⑥ 차단 해제 요청: 대표(없으면 master) 조회 → 없으면 400 `NO_CEO_FOR_OVERRIDE`. 결재선이 비어 있으면 기존 자동 채움이 대표를 넣는다. 비어 있지 않고 마지막 단계가 대표가 아니면 `{uid, approverUid, name, rank:'대표', status:'PENDING', reason:'BUDGET_OVERRIDE'}`를 **맨 뒤에** 붙인다 |
| 결재 최종 승인 `processApprovalRequest` | 두 호출부(`:297`, `:395`)에 `department_id: data.department_id ?? null` 1줄씩. 트랜잭션 함수 시작에서 `posted = []`로 비우고(재시도 대비) 지출 생성 결과를 담아, `await db.runTransaction(...)` **뒤**에 `notifyBudgetCrossing`을 호출(실패는 로그만). **예산으로 승인을 막는 코드는 넣지 않는다**(확정: 최종 단계 절대 차단 없음) |
| `FinanceService.createApprovedExpenseAndJournalInTransaction` | 전표 생성부를 `buildExpenseJournal`(신규 `src/services/budget/expenseJournal.ts`)로 옮기고 `department_id` 전달, 지출에 `journal_id`, 반환에 `posting: { department_id, account_code, date, amount } | null` |
| `POST /api/finance/expenses` (재무 직접 등록) | `checkWritePermission(canWriteFinance)` 없으면 403·쓰기 0회(Q7). 스키마에 `amount .min(1)`, `account_code: ExpenseAccount.default('848')`, `department_id: DeptKey.nullable().default(null)`. 같은 트랜잭션에서 전표(`source:'EXPENSE_CALENDAR'`) 생성. 커밋 뒤 §7 알림. 차단 없음(이미 쓴 돈) |
| `DELETE /api/finance/expenses` | 권한을 `canWriteFinance`로(본인 삭제 제거 — 승인된 지출을 기안자가 지워 예산만 빠지던 결함). 연결 전표 VOID |
| `POST /api/finance/cards/claim` | **코드 변경 없음.** 이미 `{cardTransactionId}`를 넘기므로 게이트가 `CARD`·`alreadySpent`로 처리(부서 1개 자동, 2개 이상 미배정, 차단 없음) |
| `POST /api/finance/budget/check` | **삭제**(배치 2) |

## 6. 권한 요약
| 동작 | 판정 |
|---|---|
| 예산 화면·전표 목록 보기 | §5-0 (재무 = 서버 `canViewFinance`‖`canWriteFinance`; 임원·부서장 = `Departments`의 uid 필드; 그 외 403). 지점 재무는 자기 지점 |
| 할당·예산 설정·재배정·사후 검토 | `checkWritePermission(…,'canWriteFinance')` (+지점 범위) |
| 지출 직접 등록·삭제 | 같음 |
| 지출결의서·간이지출 | 로그인한 회사원 전원. 부서는 §3 |
| 차단 해제 | 대표의 결재 승인(결재선 마지막 단계) |
- 화면 게이트는 클라 `hasPermission`이 아니라 **GET의 403**으로 판단한다(부서장·임원도 들어와야 하므로). 규칙 파일은 안 바꾼다 — 화면이 `Budgets`·`Expenses`를 직접 읽지 않게 된다.

## 7. 알림 (`notifyBudgetCrossing`, `expenseBudgetGate.ts` 안)
- 호출: 결재 최종 승인(지출결의서·카드), 간이지출 바로 등록, 재무 직접 등록 — 커밋 뒤. 재배정·수기 전표는 호출 안 함(재무가 화면으로 본다).
- 계산: 그 (연도, 부서) 라인과 계정 한도에 대해 현재 실적 `after`와 `before = after − amount`(통제 계정일 때만)로 `levelOf`. `before < 80 ≤ after` → `INFO` "예산 80% 도달", `before < 100 ≤ after` → `WARNING` "예산 초과". 한 번에 둘 다 넘으면 초과 1건만.
- 수신: `recipients = [head_uid, executive_uid]`(있는 것만) 1건 + `recipients` 없는 1건(= 회사 관리자 브로드캐스트, `notification-trigger.service.ts:8`). 제목 "[예산] 영업부 2026 — 82.0%", 본문에 계정 한도 사유.
- `ponytail:` 동시 승인 두 건이 같은 문턱을 같이 넘으면 알림이 2번 갈 수 있다. 불만이 나오면 `Budgets` 문서에 `notified_levels`를 트랜잭션으로 기록.

## 8. 테스트 목록 (vitest, Firestore 목 — 트랜잭션 목은 호출 순서를 기록해 **쓰기 뒤 get이면 실패**)
1. `budgetControl.test`: 상태 규칙(없음·POSTED·APPROVED 실적, DRAFT 대기, VOID·REJECTED 무시), 8xx 순액(차 − 대, 환입 음수), 952·1xx 제외, 통제 해제 계정은 표에만, 집행률 내림(999/1000 → 99.9, 한도 0 → null, 초과 값 유지), 미배정 사유 3종, 월/연 한도 사용액, `levelOf` 경계(79.9·80·99.9·100·차단 기준), `evaluateRequest`(예산 없음 NONE, 비통제 NONE, 부서·계정 중 높은 단계), `resolveDepartment` 표 7줄.
2. `budget/route.test`: GET 권한 4종(재무 전체·지점 재무·임원·부서장·직원 403), 연도 기본값 KST(가짜 시각 `2026-12-31T15:30:00Z` → `'2027'`), `month`·`year` 불일치 400, 옛 문서 `legacy:true`. ALLOCATION: 권한 없음 403·쓰기 0회, 결정적 ID, 같은 요청 2번 → 문서 1개, 옛 문서 흡수, 없는 부서 404, 비통제 계정 한도 400, `type:'EXPENSE'` 400(기존 200 단언 교체).
3. `budgetApi.test`(policy·entries): 정책 없을 때 기본값·`is_default`, PUT 권한 403, `me.departments`(직원 = 소속만, 재무 = 전체 + can_choose_any). entries GET 범위 403, 필터 0개·2개 400, 200행 절단. ASSIGN: 이동 후 합계 불변(집계 함수로 재계산), 같은 부서 skip, 하나라도 VOID면 400·쓰기 0회, 101건 400, 권한 없음 403·쓰기 0회.
4. `expenseBudgetGate.test`: 409 차단(쓰기 0회), 차단 해제 → 결재선 끝 대표·`budget_override`, 대표 없음 400, 기안자 대표 → 통과+`OWNER_REQUEST`, 카드(`cardTransactionId`) → 통과+`ALREADY_SPENT`, 부서 2개·미선택 400 / 카드면 null, 남의 부서 403, 직원 `COMMON` 403, 날짜 `2026-02-30` 400, 증빙일 연도 기준(12-28 증빙 → 그해 라인으로 판정). 알림: 79→81 INFO 1건·수신 2묶음, 81→85 0건, 95→130 WARNING 1건만, 알림 예외가 호출자에 안 새어 나감.
5. `budgetWritePaths.test`(finance.service·approvalProcessing): 승인 두 경로 각각 전표 `department_id` = 결재 문서 값, 지출 `journal_id`, 승인 후 알림 1회, 알림 실패해도 승인 결과 success, 두 번째 승인 쓰기 0회, 예산 초과여도 승인 성공. `createExpense`: 권한은 라우트에서(라우트 테스트 1건 포함) — 서비스는 전표 1·지출 1·멱등 1, 중복 409 → 쓰기 0회. 삭제: 전표 VOID 1회, `journal_id` 없는 옛 지출은 전표 쓰기 0회. `JournalEntrySchema.parse`가 `department_id`를 **지우지 않음**.
6. `quickExpense.test`: S5 시나리오 3개, 기준 0 → 결재, 경계(= 기준은 바로 등록), 영수증 외부 URL 400·다른 회사 경로 400, 미래 사용일 400, 중복 키 → 200 `duplicate`·쓰기 0회, 결재 전환 시 트랜잭션 쓰기 0회·`createApprovalRequest`가 `alreadySpent:true`로 1회, 부서 2개·미선택 400.
- 기존 `approvalProcessing.test.ts`(200줄)·`approvalCreation.test.ts`는 **수정하지 않는다** — 그대로 통과해야 회귀가 없다는 증거이고, 늘리면 line-guard가 깨진다.

## 9. 구현 배치 (순서대로, 각 verify = `npm run harness` 전체. 배포 단위 = **배치 1+2**, **배치 3+4** — 각 쌍은 서버 계약과 화면이 함께 바뀐다)
경로는 2026-09-26 `ls`로 확인. (신규) 표시 외에는 전부 기존 파일.

**배치 1 — 조회·설정 서버 (지출 쓰기 경로 무변경, 10파일)**
1. `src/validators/budget.schema.ts` (신규)
2. `src/lib/finance/budgetControl.ts` (신규: `DEFAULT_BUDGET_POLICY`, 상태·순액·`summarizeBudgets`, `levelOf`, `evaluateRequest`, `resolveDepartment`)
3. `src/lib/finance/budgetControl.test.ts` (신규, §8-1)
4. `src/services/budget/budgetActuals.ts` (신규: `loadPolicy`, `loadYearJournals`, `loadDeptJournals`, `resolveViewScope`)
5. `src/app/api/finance/budget/route.ts` (GET 재작성, ALLOCATION upsert, EXPENSE·옛 컬렉션 제거)
6. `src/app/api/finance/budget/route.test.ts` (§8-2, EXPENSE 200 단언 교체)
7. `src/app/api/finance/budget/policy/route.ts` (신규)
8. `src/app/api/finance/budget/entries/route.ts` (신규)
9. `src/app/api/finance/budget/budgetApi.test.ts` (신규, §8-3 — 200줄 넘으면 `policy/route.test.ts`·`entries/route.test.ts`로 나눈다, 그때 11파일)
10. `src/validators/journalEntry.schema.ts` (`JournalEntrySchema`에 `department_id`·`post_review`만)
- 착수 첫 단계: 옛 `Budgets` 문서 건수 한 줄 조회 → REVIEW §5에 덧붙임(§0 "모름").

**배치 2 — 예산 화면 (11파일 = 코드 7 + 번역 4)**
1. `src/hooks/useBudgetControl.ts` (onSnapshot 2개 제거 → GET, 연도·월, 할당·정책·재배정 호출, KST 기본 연도)
2. `src/app/[lang]/finance/budget/components/EnterpriseBudgetContent.tsx` (연도 선택, 부서 카드, 초과, 미배정·대기·사후검토 카드, 403 화면)
3. `src/components/finance/BudgetModal.tsx` (부서 선택 + 전사 공통, 연 한도, 차단 기준, 계정 한도, 작년 불러오기)
4. `src/components/finance/budget/BudgetMatrixTable.tsx` (신규: 부서 × 계정 표)
5. `src/components/finance/budget/BudgetEntriesPanel.tsx` (신규: 라인 상세·미배정·대기·사후검토 한 컴포넌트, 모드 prop)
6. `src/components/finance/budget/BudgetPolicyModal.tsx` (신규: 예산 계정 토글, 간이지출 기준액)
7. `src/app/api/finance/budget/check/route.ts` (**삭제**)
8. `src/locales/ko.json` · 9. `en.json` · 10. `ja.json` · 11. `zh.json`
- 완료 조건: 재무 계정으로 화면 스크린샷 1장(이 시점엔 전표에 부서가 없어 실적이 전부 미배정으로 보이는 게 정상) + 부서장 계정 403 아님·직원 계정 403.

**배치 3 — 쓰기 경로 서버 (12파일)**
1. `src/services/budget/expenseBudgetGate.ts` (신규: `prepareExpenseBudget`, `notifyBudgetCrossing`)
2. `src/services/budget/expenseBudgetGate.test.ts` (신규, §8-4)
3. `src/services/budget/expenseJournal.ts` (신규: `buildExpenseJournal` — `finance.service.ts:97-145`에서 이동)
4. `src/services/finance.service.ts` (승인 전표 `department_id`·`journal_id`·`posting`, `createExpense` 전표 생성, `deleteExpense` VOID)
5. `src/services/budget/budgetWritePaths.test.ts` (신규, §8-5)
6. `src/validators/finance.schema.ts` (`amount.min(1)`, `account_code`, `department_id`)
7. `src/app/api/finance/expenses/route.ts` (POST·DELETE `canWriteFinance`, 커밋 뒤 알림)
8. `src/services/approval/approvalCreation.ts` (게이트 호출, `alreadySpent`, 반환 `budget_check` — ≤10줄)
9. `src/services/approval/approvalProcessing.ts` (`department_id` 2줄, 커밋 뒤 알림)
10. `src/services/budget/quickExpense.ts` (신규)
11. `src/services/budget/quickExpense.test.ts` (신규, §8-6)
12. `src/app/api/finance/quick-expense/route.ts` (zod → 서비스 호출만)
- 수정 금지 확인: `approvalProcessing.test.ts`, `approvalCreation.test.ts`, `cards/claim/route.ts`는 diff 0.

**배치 4 — 입력 화면 (11파일 = 코드 7 + 번역 4)**
1. `src/hooks/useQuickExpenseSubmit.ts` (`idempotency_key`(`crypto.randomUUID()`, 제출 1회당 고정), `receipt_url`, `account_code`, `date`, `department_id`, 응답 `mode`)
2. `src/components/mobile/modals/MobileQuickExpenseModal.tsx` (`R2Uploader` 영수증 필수, 계정 선택(기본 848), 사용일, 부서 칸(2개 이상일 때), 결과 문구 2종)
3. `src/components/finance/budget/DepartmentSelect.tsx` (신규: `GET /budget/policy`의 `me`로 그리는 네이티브 `<select>`, 1개면 숨김+자동)
4. `src/components/approval/approval-form/ExpenseAccountSelect.tsx` (기존 bridge에 `spendDate`·`departmentId` 추가 — `ApprovalFormModal.tsx`를 안 건드리려고)
5. `src/components/approval/approval-form/GeneralFormSection.tsx` (지출결의서일 때 증빙일·부서 칸)
6. `src/components/approval/approval-form/useApprovalFormSubmit.ts` (bridge 값을 formData에, `t` 전달 — 증분 ≤ 6줄, 192 → 200 이하)
7. `src/hooks/approval-dashboard/approvalActions.ts` (지출결의서 payload에 `date`·`department_id`, 409 → `window.confirm` 후 `budget_override_request:true` 1회 재전송, 200 응답 `budget_check.level`이 NOTIFY/WARN이면 경고 토스트. 선택 인자 `tr`로 문구 번역)
8. `src/locales/ko.json` · 9. `en.json` · 10. `ja.json` · 11. `zh.json`
- 완료 조건: FLOW §2 경로 브라우저 주행 단계별 스크린샷(PRD S9) + 모바일 간이지출 375px 1장.

- 모든 배치: COBIL-admin 변경 없음, `firestore.rules`·`firestore.indexes.json` 변경 없음(단일 필드 조건만).
- 후속(이 배치 밖, REVIEW §2): 전표 입력 화면 부서 칸, 지출 캘린더 계정·부서 칸, 카드 청구 부서 선택, `budgetEngine.ts` 정리, 전표 확정 방식 설정.
