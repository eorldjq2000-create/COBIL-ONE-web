# SPEC — 예산 집행률 살리기

> 짝 문서: PRD.md · FLOW.md · WIREFRAME.md · REVIEW.md. 사장님 답(REVIEW §3)이 오기 전에는 각 질문의 A안으로 간다.

## 0. 현황 (2026-09-25 코드 조사, 읽기 전용)

| 항목 | 현재 상태 | 근거 |
|---|---|---|
| 예산 할당 | `POST type:'ALLOCATION'` → `Budgets`에 **자동 ID 새 문서** `{department(자유 문자열), year(문자열), total_allocated, spent:0, created_at, created_by}`. 같은 부서를 또 할당하면 카드가 하나 더 생김 | `src/app/api/finance/budget/route.ts:87-103` |
| 예산 조회 GET | `BudgetAllocations`·`BudgetTransactions`를 읽음 — `Budgets`는 안 읽음. **호출하는 화면 0건** | `route.ts:23-24,39-40`, grep `api/finance/budget` |
| 지출 트랜잭션 POST | `type:'EXPENSE'` → `BudgetTransactions`에 기록. **호출 0건**(테스트만) | `route.ts:105-123`, `route.test.ts:39-117` |
| 쓰기 권한 판정 | `hasPermission(serverUser,'canWriteFinance', defaultWriteRankLevel ?? 4)`. 숫자 인자는 "직급 가중치 ≥ 값"인데 가중치 최소가 10이라 **설정 없는 회사는 사원도 통과** | `route.ts:85,89,107`, `src/utils/permissions/clientPermissions.ts:69-71`, `src/constants/rankWeight.ts:3-14` |
| 서버용 쓰기 판정 | `checkWritePermission(uid, cc, key, db)` — 옛 1~8 척도를 10~100으로 환산, 기본 40 | `src/utils/permissions/serverPermissions.ts:66-79,150-158` |
| 예산 화면 훅 | `Budgets` 전체를 연도 필터 없이 onSnapshot(`year` 상태는 있으나 미사용), `Expenses` **전체**를 onSnapshot(제한 없음), 부서 칸은 `department‖category`, 날짜 없으면 UTC 오늘 | `src/hooks/useBudgetControl.ts:34,46-49,77-80,87,90` |
| 예산 화면 | 집행률 `Math.min(100, …)`로 초과 숨김, "개 부서" 문구 하드코딩 | `src/app/[lang]/finance/budget/components/EnterpriseBudgetContent.tsx:38,83,90` |
| 지출 쓰기 ① 수동 등록 | `POST /api/finance/expenses` → `createExpense`: `{title, category:'FIXED'｜'VARIABLE', amount(정수), date, branch, memo, created_at, created_by(uid), status:'PENDING'}`, 멱등키 `System_Idempotency_Logs/{key}` 트랜잭션. **권한 검사 없음**(로그인만) | `src/app/api/finance/expenses/route.ts:6-36`, `src/services/finance.service.ts:9-48`, `src/validators/finance.schema.ts:3-11` |
| 지출 쓰기 ② 결재 최종 승인 | `doc_type==='지출결의서'‖'EXPENSE'‖제목에 '지출결의'` → `createApprovedExpenseAndJournalInTransaction`: `{title, category, amount, date(없으면 KST 오늘), branch, memo, approval_doc_id, created_by, status:'APPROVED'}` + `JournalEntries` 1건, 같은 트랜잭션 | `src/services/approval/approvalProcessing.ts:345-359`, `finance.service.ts:53-105` |
| ②의 구멍 | 결재선 없는 **단순 결재** 경로는 지출을 안 만든다. 자동전결(`Workflow_Docs`)도 안 만든다 | `approvalProcessing.ts:249-291`, `:182-231` |
| ②의 멱등 | 트랜잭션 첫 읽기에서 `status`가 PENDING/IN_PROGRESS가 아니면 거부 → 같은 문서 두 번 승인 불가 | `approvalProcessing.ts:153-159` |
| 지출 쓰기 ③ 간이지출 | `Expenses`에 `{company_code, amount, description, status:'draft', receipt_url, created_by(**이름**), created_at}` — **date 없음** + `ApprovalDocs`에 기안. `ApprovalDocs`는 결재 허용 컬렉션이 아니고 결재함도 안 읽음 → **영원히 draft** | `src/app/api/finance/quick-expense/route.ts:32-56`, `approvalProcessing.ts:8`, `src/hooks/approval-dashboard/fetchApprovalData.ts:9-22` |
| 간이지출 화면 | 모바일 대시보드 빠른 실행 | `src/app/[lang]/mobile/dashboard/components/MobileQuickActionsGrid.tsx:7,75`, `src/hooks/useQuickExpenseSubmit.ts:10-30` |
| 지출 쓰기 ④ 카드 1-클릭 기안 | 서버 호출 없음. 화면 상태만 `APPROVAL_PENDING`으로 바꾸고 토스트 | `src/app/[lang]/finance/cards/components/CardsContent.tsx:90-96` |
| 지출 삭제 | `DELETE /api/finance/expenses?id=` 본인 또는 master/admin, 트랜잭션 | `expenses/route.ts:38-71`, `finance.service.ts:110-127` |
| 결재 양식 | 기안 모달 양식 목록에 **지출결의서가 없음**(양식관리 템플릿에만 있음) | `src/components/approval/approval-form/constants.ts:1`, `src/components/approval/form-manage/types.ts:14` |
| 결재 기안 전송 | 일반 문서 payload에서 `idempotency_key`가 빠짐(폼은 만들어 보냄) → 서버 중복 방지 미작동 | `src/hooks/approval-dashboard/approvalActions.ts:66-73`, `src/components/approval/approval-form/useApprovalFormSubmit.ts:103-116`, `src/services/approval/approvalCreation.ts:16-30` |
| 결재 문서 저장 | 휴가 외 문서는 payload를 **통째로 펼쳐** 저장 | `approvalCreation.ts:119-129` |
| 부서 | `Companies/{cc}/Departments/{id}` `{dept_name, branch, head_uid, member_uids, …}`, 사용자 쪽은 `Users.dept_ids[]`(옛 단일 `dept_id` 흡수) | `src/components/staff/departments/types.ts:3-13`, `src/app/api/hr/departments/createUpdateDept.ts:51,72-80`, `deleteAssignDept.ts:38-57` |
| 규칙 | `Companies/**` 쓰기 거부, `Departments` 회사원 읽기, `Expenses` 읽기 = `resource.data.uid==본인‖master‖admin‖level≥7`(단, **어느 쓰기 경로도 `uid`를 안 씀**), `Budgets` 읽기 = master‖admin‖level≥7 | `firestore.rules:5-8,330-332,583-586,589-591,158-174` |
| 가점유 엔진 | `reserveBudgetCommitment`·`finalizeBudgetCommitment` — 문서 ID `${deptId}_${yearMonth}`, 클라이언트 SDK 쓰기(규칙상 실패), **호출 0건**. `calculateBudgetStatus`만 테스트에서 사용 | `src/lib/finance/budgetEngine.ts:68-123`, `src/lib/finance/finance.test.ts:2` |
| 관리자앱 | `Budgets`·`Expenses`·`BudgetTransactions`·`BudgetAllocations` 참조 0건 | `코빌원/COBIL-admin/src` grep, 2026-09-25 |
| 도구 | `toKstDateString()` `src/lib/kst.ts:35`, `logWORMEvent()` `src/lib/audit/wormLogger.ts:29`, 조사 스크립트 선례 `scripts/audit/launch-census.mjs` | |

**모름(추측 금지, 배치 1에서 확인)**: 실데이터에 `Budgets`·`BudgetAllocations`·`BudgetTransactions`·draft 간이지출이 몇 건인지 → §7 조사 스크립트. `verifyUser()`가 돌려주는 `userData`에 `custom_permissions`가 들어 있는지 → 배치 1 라우트 테스트에서 확인, 없으면 지금처럼 `Users/{uid}`를 다시 읽는다(`route.ts:80`).

## 1. 데이터 모델

### 1-1. 예산 라인 `Companies/{cc}/Budgets/{id}` — 기존 컬렉션, 필드 추가
```ts
{
  year: string;            // 'YYYY' — 기존 타입(문자열) 유지
  dept_id: string;         // Departments 문서 ID 또는 'COMMON'(전사 공통)   ← 신규
  department: string;      // 표시 이름 사본: '영업팀' | '전사 공통' — 기존 필드명 유지
  branch: string | null;   // 부서 지점 사본                                  ← 신규
  total_allocated: number; // 정수 ≥ 0
  spent: number;           // 정수. 서버만 FieldValue.increment로 증감
  created_at, created_by, updated_at, updated_by
}
```
- **라인 = (year, dept_id)**. 신규 문서 ID는 **`${year}_${dept_id}`**(결정적) → 동시 할당 두 건이 같은 문서를 쓰므로 중복 카드가 원리적으로 안 생긴다.
- 옛 문서(자동 ID, `dept_id` 없음)는 **그대로 살아 있는 라인**이다. 화면에 "부서 미연결" 표시, 예산 선택 목록에도 나온다. 같은 연도에 같은 이름의 부서로 할당하면 그 옛 문서를 **흡수**(dept_id·branch 채움)한다 — §5-2.
- 부서 문서가 나중에 삭제돼도 라인은 `department` 사본으로 계속 보인다. 라인 삭제 API는 없다(한도 0으로 수정).
- `Departments` 이름을 바꿔도 라인 이름 사본은 다음 할당 수정 때 갱신된다(v1은 자동 동기화 안 함).

### 1-2. 지출 `Companies/{cc}/Expenses/{id}` — 기존 컬렉션, 필드 추가
| 필드 | 타입 | 뜻 |
|---|---|---|
| `budget_id` | `string｜null` | **실제로 반영된** 예산 라인. 없거나 null이면 미배정 |
| `budget_posted_amount` | `int ≥ 0` | 그 라인 `spent`에 더한 금액. 빼기는 **이 값만큼** 한다(지출 금액을 다시 계산하지 않음) |
| `budget_requested_id` | `string｜null` | 요청은 있었는데 반영 못 했을 때 요청값 |
| `budget_skip_reason` | `'BUDGET_NOT_FOUND'｜'YEAR_MISMATCH'｜'ZERO_AMOUNT'｜null` | 반영 못 한 이유 |
| `budget_assigned_by`, `budget_assigned_at` | uid, Timestamp | 사후 배정(§5-4)일 때만 |

불변식: `budget_id != null ⇔ budget_posted_amount > 0`. 모든 라인에서 `spent == Σ budget_posted_amount (budget_id == 그 라인)` — §7 조사 스크립트가 드리프트를 잰다.

### 1-3. 결재 문서 `Companies/{cc}/Approvals/{id}` (지출결의서) — 필드 추가
- `budget_id: string｜null`, `budget_label: string｜null`(결재자 화면 표시용 사본). 기안 때 서버가 검증 후 저장(§5-5). 최종 승인 때 이 값으로 반영.

### 1-4. 정리 대상 (REVIEW Q5)
- `BudgetAllocations`·`BudgetTransactions`: §7 조사에서 **전 회사 0건이면** GET 읽기와 `type:'EXPENSE'` 쓰기를 제거한다. 1건이라도 있으면 제거하지 않고 멈춰서 사장님께 보고(데이터 옮길지 결정).
- 새 원장 컬렉션은 만들지 않는다. **지출 문서 자체가 원장**이고 `Budgets.spent`는 그 합계의 캐시다. 이유: 원장을 따로 두면 "지출은 있는데 원장 항목이 없다"는 두 번째 불일치가 생긴다. 지출 문서에 반영액을 적으면 멱등 표식과 빼기 근거가 한곳에 있다.

## 2. 집계 규칙

- 연도 `Y`의 라인 = `Budgets where year == Y`.
- 라인별: `remaining = total_allocated − spent`(음수 가능), `rate = total_allocated > 0 ? floor(spent × 1000 / total_allocated) / 10 : null`(소수 1자리 **내림** — 실제로 다 쓰기 전에 100%로 보이지 않게), `over = total_allocated > 0 && spent > total_allocated`. `rate`가 null이면 화면은 "한도 미설정".
- 전사: `Σ total_allocated`, `Σ spent`, 같은 식의 `rate`. 100%에서 **자르지 않는다**.
- **집행으로 세는 지출 상태** = `APPROVED`(결재 경로) · `PENDING`(수동 등록 — 이 상태에서 바뀌는 코드가 없어 사실상 확정 장부 기재, `finance.service.ts:34`). `draft`(간이지출 옛 문서)는 세지 않는다.
- **미배정** = 연도 `Y`(`date` 기준 `Y-01-01`~`Y-12-31`, KST 달력 문자열) 지출 중 세는 상태이면서 `budget_posted_amount`가 없거나 0인 것. 건수·금액 합계를 따로 보여주고 **전사 집행률 분자에는 넣지 않는다**(대응하는 한도가 없으므로). 화면에 "미배정 N원은 집행률에 포함되지 않습니다" 문구.
- `date` 없는 지출(옛 간이지출)은 어느 연도에도 안 잡힌다 → 조사 스크립트가 따로 센다.

## 3. 반영 규칙 (순수 함수 `planPosting`, `src/lib/finance/budgetPosting.ts`)

```ts
planPosting({ requestedId, budget /* 문서 데이터|null */, expenseDate /* YYYY-MM-DD */, amount })
  → { budget_id, budget_posted_amount, budget_requested_id, budget_skip_reason }
```
| 입력 | 결과 |
|---|---|
| `requestedId` 없음 | 전부 null/0, 사유 null (그냥 미배정) |
| `budget == null` | 미반영, `BUDGET_NOT_FOUND` |
| `budget.year != expenseDate.slice(0,4)` | 미반영, `YEAR_MISMATCH` |
| `floor(amount) <= 0` | 미반영, `ZERO_AMOUNT` |
| 그 외 | `budget_id = requestedId`, `budget_posted_amount = floor(amount)` |

- 경로마다 쓰는 법이 다르다: **사람이 방금 고른 경로**(수동 등록·기안 상신·사후 배정)는 미반영 사유가 나오면 **400으로 거절**(바로 고칠 수 있으니까). **결재 최종 승인**은 절대 막지 않고 사유를 남긴 채 미배정으로 저장(승인자 잘못이 아니고, 돈은 이미 나가기로 결정됨).
- 예산 초과는 반영을 막지 않는다(REVIEW Q2 A). 응답에 `over_budget: true`만 실어 화면이 경고한다.

## 4. 트랜잭션·멱등 (전부 firebase-admin `runTransaction`, **모든 get이 첫 쓰기보다 먼저**)

| 경로 | 읽기(순서대로) | 쓰기 | 멱등 근거 |
|---|---|---|---|
| 수동 등록 `createExpense` | 멱등 로그 → (budget_id 있으면) 예산 문서 | 지출(예산 필드 포함) · 멱등 로그 · 예산 `spent += posted` | 기존 `System_Idempotency_Logs/{key}` 존재 시 409 (`finance.service.ts:16-19`) — 409면 `spent` 변화 0 |
| 결재 최종 승인(다단계 마지막·단순 결재 **둘 다**) | 기존 읽기(결재 문서·정책·결재권자·휴가 잔여) → (지출 문서이고 budget_id 있으면) 예산 문서 | 결재 문서 상태 · 지출 · 전표 · 예산 `spent += posted` | 결재 문서 상태 전이 PENDING→APPROVED가 같은 트랜잭션(`approvalProcessing.ts:157`) — 재시도·중복 클릭은 "이미 처리" |
| 지출 삭제 `deleteExpense` | 지출 → (반영돼 있으면) 그 예산 | 지출 삭제 · 예산 `spent −= budget_posted_amount` | 없는 지출은 기존대로 오류, 두 번째 삭제에서 빼기 0회 |
| 사후 배정 `assign` | 지출 N건(`getAll`) → 옛 예산들 → 새 예산 | 지출 N건 필드 · 예산별 **합산 증감 1회씩** | 상태 설정형("X의 예산을 Y로") — 이미 Y인 지출은 건너뜀. 재요청해도 결과 같음 |
| 할당 `ALLOCATION` | 부서 문서 → `Budgets/${year}_${dept_id}` → (없으면) 그 연도 라인 목록(옛 문서 흡수용) | 라인 1개 set/update | 설정형(한도 = 값). 같은 값 재요청은 변화 0 |

- `approvalProcessing.ts`는 380줄(200줄 초과 기존 파일)이다. 넣는 줄을 줄이려고 반영 코드는 `src/services/budget/budgetLedger.ts`의 두 함수로 뺀다: `readBudgetForPosting(t, db, cc, budgetId)`(읽기만), `applyPostingWrites(t, db, cc, plan)`(쓰기만). 승인 경로 두 곳은 "읽기 1줄 + 기존 지출 생성 호출에 plan 전달" 정도만 바뀐다.
- 지출 생성 판정(`doc_type==='지출결의서'‖'EXPENSE'‖제목 '지출결의'`)은 두 경로가 같이 쓰도록 `FinanceService.isExpenseApproval(data)`로 뺀다(지금은 `approvalProcessing.ts:346-348` 한 곳에만 있음).
- 쓰기 건수: 배정 1회 최대 100건 + 예산 최대 101건 < Firestore 트랜잭션 한도 500.
- 연도·날짜: 지출 연도 = `date.slice(0,4)`(이미 KST 문자열). 결재 경로 지출 날짜 = `data.date ‖ toKstDateString()`(`finance.service.ts:72` 그대로). 조회 기본 연도 = `toKstDateString().slice(0,4)`.

## 5. API (전부 `verifyUser` → 회사코드는 토큰 사용자 문서에서. zod: `src/validators/budget.schema.ts`)

공통 zod 부품:
```ts
const Year = z.string().regex(/^\d{4}$/).refine(y => +y >= 2000 && +y <= 2100);
const DocId = z.string().min(1).max(128).regex(/^[^/]+$/);      // 경로 주입 차단
const DeptKey = z.union([z.literal('COMMON'), DocId]);
const Won = z.number().int().min(0).max(1_000_000_000_000);
```
오류 본문은 `{ error: 고정 문구, code }`. 원본 예외 메시지는 응답에 싣지 않는다(error-leak 게이트).

### 5-1. `GET /api/finance/budget?year=YYYY` — 예산 화면 한 번에
- 권한: `canViewFinance`(서버에서 `hasPermission(serverUser,'canViewFinance')` — 화면 게이트 `useBudgetControl.ts:137`과 같은 판정, 기본 허용·개인 회수 가능). 없으면 403.
- zod: `{ year: Year.optional() }`, 없으면 KST 올해.
- 읽기: `Budgets where year==Y` + `Expenses where date >= 'Y-01-01' and date <= 'Y-12-31'`(단일 필드 범위 — 복합 인덱스 불필요, `useExpenseDashboard.ts:66-70`이 이미 같은 형태).
- 응답:
```ts
{ year, lines: [{ id, dept_id: string|null, department, branch: string|null,
                  total_allocated, spent, remaining, rate: number|null, over: boolean, legacy: boolean }],
  totals: { total_allocated, spent, remaining, rate: number|null },
  unassigned: { count, amount },
  recent: [{ id, date, title, amount, budget_id, department: string|null }]   // 최근 10건
}
```
- 한 해 지출 전체를 읽는다. `ponytail:` 연 수천 건까지는 문제없음. 느려지면 `Companies/{cc}/BudgetStats/{year}`에 미배정 카운터를 두는 쪽으로.

### 5-2. `POST /api/finance/budget` — 할당(한도 설정)
- 권한: `checkWritePermission(uid, cc, 'canWriteFinance', db)`. 기존 `defaultWriteRank ?? 4` 판정은 **삭제**(§0 버그).
- zod: `{ type: z.literal('ALLOCATION'), year: Year, dept_id: DeptKey, total_allocated: Won }.strict()`
- 동작: `dept_id !== 'COMMON'`이면 `Departments/{dept_id}` 없을 때 404 `DEPT_NOT_FOUND`. 트랜잭션: `Budgets/${year}_${dept_id}` 있으면 한도 수정 → 없으면 그 연도 라인 중 `dept_id` 없고 `department.trim() === dept_name`인 옛 문서를 흡수(dept_id·branch 채우고 한도 수정, 여러 개면 가장 오래된 것 하나) → 그것도 없으면 새로 만든다(`spent: 0`).
- 응답 `{ id, created, adopted }`. 커밋 후 WORM 1건(`BUDGET_ALLOCATION`, before/after 한도).
- `type:'EXPENSE'`: REVIEW Q5 A 확정 시 제거 → 400 `INVALID_TYPE`.

### 5-3. `GET /api/finance/budget/options?year=YYYY` — 예산 선택 목록(신규)
- 권한: 같은 회사 로그인 사용자 전원(기안자도 골라야 하므로).
- 응답 `{ lines: [{ id, label, remaining?: number }], suggested_id: string|null }`. `label` = `department`(+ 지점이 있으면 `지점 · 부서`). `remaining`은 `canViewFinance`일 때만 싣는다(금액은 재무 정보).
- `suggested_id`: 호출자 `Users.dept_ids` 중 그 연도 라인이 있는 부서가 **정확히 1개**면 그 라인, 아니면 null.

### 5-4. `POST /api/finance/budget/assign` — 사후 배정·재배정·해제(신규, 백필 경로)
- 권한: `canWriteFinance`(서버 판정).
- zod: `{ expense_ids: z.array(DocId).min(1).max(100).refine(중복 없음), budget_id: DocId.nullable() }.strict()`
- 전부 아니면 전무: 지출 하나라도 없거나, 세는 상태(APPROVED/PENDING)가 아니거나(`EXPENSE_NOT_ASSIGNABLE`), `planPosting`이 미반영 사유를 내면 400이고 **쓰기 0회**.
- 응답 `{ moved, skipped_same, over_budget }`. 커밋 후 WORM 1건(`BUDGET_ASSIGN`, 건수·합계·대상).

### 5-5. 기존 경로 변경
| 경로 | 변경 |
|---|---|
| `POST /api/finance/expenses` | `ExpensePayloadSchema`에 `budget_id: DocId.nullable().optional()`. **budget_id가 있으면** `canWriteFinance` 필요(REVIEW Q7 A). 미반영 사유는 400(`BUDGET_NOT_FOUND`/`BUDGET_YEAR_MISMATCH`). 응답에 `over_budget` |
| `DELETE /api/finance/expenses` | 반영액만큼 빼기(§4). 권한 규칙은 그대로 |
| 결재 기안 `createApprovalRequest` (휴가 외) | `budget_id`가 있으면: 자동전결이면 400 `BUDGET_NOT_ALLOWED_FOR_AUTO`, `doc_type`이 `지출결의서`/`EXPENSE`가 아니면 400, `amount`가 1 이상 정수가 아니면 400, 예산 없음·연도(KST 오늘)가 다르면 400. 통과하면 `budget_id`·`budget_label` 저장 |
| 결재 최종 승인 | 두 경로(다단계 마지막 `:327-359`, 단순 결재 `:249-291`)에서 지출 문서면 `readBudgetForPosting` → 지출 생성에 plan 전달. 단순 결재 경로에도 지출·전표 생성을 **추가**(§0 구멍) |
| `POST /api/finance/quick-expense` | REVIEW Q3 A: `Expenses`(draft)·`ApprovalDocs`를 더는 쓰지 않고 `createApprovalRequest(cc, { doc_type:'지출결의서', title:'[간이지출] 이름 - ₩금액', amount, reason: memo, attached_file_url: receiptUrl, budget_id? }, uid)` 호출. 응답 `{ success, approvalId }`(클라이언트는 `res.ok`만 봄 — `useQuickExpenseSubmit.ts:23`) |

## 6. 권한 요약
| 동작 | 판정 |
|---|---|
| 예산 화면·지출 목록 보기 | `canViewFinance` (서버 판정, 화면 게이트와 동일) |
| 예산 선택 목록 | 회사 구성원 전원, 금액은 `canViewFinance`만 |
| 할당·배정 | `checkWritePermission(…,'canWriteFinance')` |
| 수동 지출에 예산 연결 | 같음 |
| 지출결의서에 예산 선택 | 기안 가능한 전원(검증은 서버) |
- 예산 화면 훅은 `Budgets`·`Expenses` 직접 구독을 **그만두고** 5-1 GET을 부른다. 규칙 파일은 안 바꾼다(`Budgets` 규칙은 level≥7, 화면 게이트는 `canViewFinance`라 지금은 둘이 어긋남 — 서버 경유로 하나로 맞춘다).

## 7. 조사(읽기 전용)와 백필
- `scripts/audit/budget-census-core.mjs`(순수 집계) + `scripts/audit/budget-census.mjs`(실행기, `launch-census.mjs`와 같은 틀, `applicationDefault()` 자격증명). **쓰기 코드 0줄.** 인자 `--company <cc>` 선택.
- 회사별 출력(JSON): `budgets{total, legacy_no_dept_id, dup_year_department, years}`, `budget_allocations`, `budget_transactions`, `expenses{total, by_status, missing_date, with_budget_id, by_year{count, amount}}`, `approval_docs_orphan`, `departments`, `users_with_dept_ids`, `drift[{budget_id, spent, sum_posted}]`.
- **실행 시점**: 배치 1 착수 전 1회(Q5 판단 근거), 배치 2 배포 후 1회(드리프트 0 확인), 백필 후 1회.
- **백필 = 화면**: 미배정 목록(§5-4)에서 재무 권한자가 골라 배정. 일괄 자동 배정 스크립트는 만들지 않는다(REVIEW Q4 A — 지점→부서 대응이 1:1이 아니라서 추측 배정이 된다).

## 8. 테스트 목록 (vitest, Firestore는 목 — 트랜잭션 목은 get/set/update 호출 순서를 기록해 **get이 쓰기 뒤에 오면 실패**)
1. `planPosting` 표 5줄 + 금액 소수 → 내림, 음수 → `ZERO_AMOUNT`.
2. 집계: rate 내림(999/1000 → 99.9), 한도 0 → null, 초과 over=true·100 초과 값 유지, 미배정에서 draft·date 없음 제외.
3. GET: 403(권한 없음), 연도 기본값이 KST(가짜 시각 `2026-12-31T15:30:00Z` → `'2027'`), 옛 문서 `legacy:true`.
4. ALLOCATION: 권한 없으면 403·쓰기 0회, 회사 설정 없는 사원 403(버그 회귀), 결정적 ID로 생성, 같은 요청 두 번 → 문서 1개, 옛 문서 흡수, 없는 부서 404.
5. options: 금액 필드가 `canViewFinance` 없는 사용자 응답에 **없음**, 부서 1개면 suggested, 2개면 null.
6. createExpense + budget: spent 증가, 멱등키 중복 409 → increment 0회, 다른 연도 예산 400 → 지출 쓰기 0회.
7. 결재 최종 승인: 다단계 마지막·단순 결재 각각 지출 1·전표 1·increment 1, 두 번째 승인 거부 시 쓰기 0회, 연도 불일치 → 승인 성공·지출 `YEAR_MISMATCH`·increment 0회, 예산 없는 결재 → 기존 동작 그대로.
8. 기안: 자동전결+budget_id 400, 기안서+budget_id 400, 금액 없음 400, 정상 → `budget_label` 저장.
9. 삭제: 반영된 지출 삭제 → decrement 1회(정확한 반영액), 미반영 지출 삭제 → 예산 쓰기 0회.
10. assign: 이동(옛 −·새 +·합 불변), 같은 예산 → no-op, 100건 초과 400, 하나라도 draft면 400·쓰기 0회, `budget_id:null` 해제.
11. 간이지출: `Approvals`에 지출결의서 1건, `Expenses`·`ApprovalDocs` 쓰기 0회.

## 9. 구현 배치 (순서대로, 각 verify = `npm run harness` 전체)

**배치 1 — 조사 + 읽기·할당 (쓰기 경로 무변경)**
1. `scripts/audit/budget-census-core.mjs` (신규)
2. `scripts/audit/budget-census.mjs` (신규)
3. `src/validators/budget.schema.ts` (신규)
4. `src/lib/finance/budgetPosting.ts` (신규: `planPosting`, `summarizeBudgets`)
5. `src/lib/finance/budgetPosting.test.ts` (신규, §8-1·2)
6. `src/app/api/finance/budget/route.ts` (GET 재작성, ALLOCATION 설정형·서버 권한·WORM, EXPENSE는 Q5 결과에 따라)
7. `src/app/api/finance/budget/route.test.ts` (§8-3·4, EXPENSE 200 단언은 Q5 A면 400으로 교체)
8. `src/app/api/finance/budget/options/route.ts` (신규)
9. `src/app/api/finance/budget/options/route.test.ts` (신규, §8-5)
10. `src/app/api/finance/budget/expenses/route.ts` (신규: `?year=&budget_id=` 또는 `&unassigned=1`, 최대 200건, `canViewFinance`)
- 착수 조건: 조사 스크립트를 실데이터에 1회 돌려 결과를 REVIEW에 붙인다(스크립트는 이 배치 첫 커밋).

**배치 2 — 쓰기 경로(spent 증감)** (11파일: 코드 8 + 테스트 3)
1. `src/services/budget/budgetLedger.ts` (신규: `readBudgetForPosting`, `applyPostingWrites`, `reverseInTransaction`, `assignExpenses`)
2. `src/services/budget/budgetWritePaths.test.ts` (신규, §8-6·9·10·11 — 여러 모듈을 한 파일에서 검사)
3. `src/services/finance.service.ts` (`createExpense`·`createApprovedExpenseAndJournalInTransaction`·`deleteExpense`에 예산, `isExpenseApproval`)
4. `src/validators/finance.schema.ts` (`budget_id`)
5. `src/app/api/finance/expenses/route.ts` (budget_id 있을 때 쓰기 권한, 400 코드 매핑)
6. `src/services/approval/approvalProcessing.ts` (두 승인 경로)
7. `src/services/approval/approvalProcessing.budget.test.ts` (신규, §8-7)
8. `src/services/approval/approvalCreation.ts` (§5-5 기안 검증)
9. `src/services/approval/approvalCreation.test.ts` (기존 파일에 §8-8 추가)
10. `src/app/api/finance/budget/assign/route.ts` (신규)
11. `src/app/api/finance/quick-expense/route.ts` (Q3 A)
- 기존 `src/services/approval/approvalProcessing.test.ts`는 수정하지 않는다(그대로 통과해야 회귀가 없다는 증거).

**배치 3 — 화면 (코드 13 + 번역 4, 10 초과라 필요하면 3a 예산 화면 1~5 / 3b 입력 경로 6~13으로 나눈다)**
1. `src/hooks/useBudgetControl.ts` (구독 2개 제거 → GET, 연도, 미배정, 배정)
2. `src/app/[lang]/finance/budget/components/EnterpriseBudgetContent.tsx` (연도 선택, 초과 표시, 미배정 카드 — 200줄 넘으면 3·4로 분리)
3. `src/components/finance/BudgetModal.tsx` (부서 선택 + 전사 공통, 한도 수정 모드)
4. `src/components/finance/budget/UnassignedExpensesPanel.tsx` (신규)
5. `src/components/finance/budget/BudgetLineSelect.tsx` (신규: options API 쓰는 공용 선택 칸)
6. `src/components/approval/approval-form/constants.ts` (`DOC_TYPES`에 `지출결의서`)
7. `src/components/approval/ApprovalFormModal.tsx` (지출결의서일 때 선택 칸 전달)
8. `src/components/approval/approval-form/GeneralFormSection.tsx` (선택 칸, 지출결의서면 금액 필수)
9. `src/components/approval/approval-form/useApprovalFormSubmit.ts` (`budget_id` 상태·전송)
10. `src/hooks/approval-dashboard/approvalActions.ts` (`budget_id`·`idempotency_key` 전달 — §0 누락 수정)
11. `src/components/finance/expense-calendar/ExpenseAddModal.tsx` (선택 칸)
12. `src/components/finance/ExpenseCalendarTab.tsx` (제출 타입에 `budget_id`)
13. `src/hooks/useExpenseDashboard.ts` (`ExpenseItem.budget_id?`)
- 번역: `src/locales/{ko,en,ja,zh}.json`
- 완료 조건: FLOW §2 경로 브라우저 주행 스크린샷(PRD S9).

- COBIL-admin: 변경 없음. 규칙·인덱스 파일 변경 없음(단일 필드 조건만 사용).
