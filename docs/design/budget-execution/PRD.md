# PRD — 예산 집행률 살리기

> 작성 2026-09-25 · 대상 앱 MY-DB(고객 ERP) · 상태: 설계 초안(구현 전)
> 짝 문서: SPEC.md(구현 명세) · FLOW.md(흐름) · WIREFRAME.md(화면) · REVIEW.md(위험·질문)
> 사장님 원칙(2026-09-25): 만든 모듈은 지우거나 "준비중"으로 내리지 말고 **실데이터와 실제 입력 경로를 붙여 살린다.**

## 1. 한 줄 요약
지출을 등록하거나 지출결의서가 최종 승인될 때 **"어느 예산에서 쓰는지"를 고르게 하고**, 서버가 같은 트랜잭션 안에서 그 예산의 집행액(`spent`)을 올린다. 예산을 고르지 않은 지출은 **"미배정 지출"**로 따로 보여서 조용히 사라지지 않는다.

## 2. 왜 하는가 (현황, 코드 근거)
- 예산 화면(`/[lang]/finance/budget`)의 집행률은 **항상 0%**다. `Budgets.spent`는 할당 때 `0`으로 써지고(`src/app/api/finance/budget/route.ts:98`) **이 값을 올리는 코드가 저장소 전체에 없다.**
- 지출 문서(`Companies/{cc}/Expenses`)에는 부서가 없다. 쓰는 곳 3군데 모두 `category`·`branch`만 쓴다(`src/services/finance.service.ts:25-35,75-86`, `src/app/api/finance/quick-expense/route.ts:36-44`). 그래서 화면 하단 "지출 증빙 내역"의 부서 칸은 `category`로 대체 표시된다(`src/hooks/useBudgetControl.ts:87`).
- 예산 API의 조회(GET)는 **아무도 안 쓰는 컬렉션 두 개**(`BudgetAllocations`, `BudgetTransactions`)를 읽는다(`route.ts:23-24,39-40`). 할당(POST)은 `Budgets`에 쓴다(`route.ts:94`). 즉 GET으로 조회하면 방금 넣은 예산이 안 보인다. 화면은 GET을 안 쓰고 `Budgets`를 직접 구독해서 겨우 보인다(`useBudgetControl.ts:46-49`).
- `POST type:'EXPENSE'`(지출 트랜잭션 기록)는 **호출하는 화면이 0건**이다(테스트 `route.test.ts:39-117`만 호출).
- 부서는 이미 있다: `Companies/{cc}/Departments`(부서명·지점·멤버, `src/app/api/hr/departments/createUpdateDept.ts:51`)와 `Users.dept_ids`(`createUpdateDept.ts:72-80`). 예산 할당 모달만 부서를 **자유 입력 문자열**로 받는다(`src/components/finance/BudgetModal.tsx:47-48`).
- 곁가지로 발견한 결함(이 설계가 고치는 것만): 지출결의서가 결재 양식 목록에 없다(`src/components/approval/approval-form/constants.ts:1`), 결재선 없는 단순 결재로 승인된 지출결의서는 지출 문서가 안 생긴다(`src/services/approval/approvalProcessing.ts:249-291`), 간이지출은 결재함이 읽지 않는 `ApprovalDocs`에 기안을 써서 **영원히 승인되지 않는다**(`quick-expense/route.ts:34`, `src/hooks/approval-dashboard/fetchApprovalData.ts:9-22`).

## 3. 사용자와 시나리오
| 사용자 | 하는 일 |
|---|---|
| 재무 권한자(`canWriteFinance`) | 연도별로 부서 예산 한도를 정하고 고친다. 미배정 지출을 골라 예산에 배정한다. 수동 지출 등록 때 예산을 고른다 |
| 예산 열람자(`canViewFinance`) | 부서별·전사 집행률, 잔여, 초과, 미배정 지출을 본다 |
| 기안자(모든 직원) | 지출결의서를 올릴 때 "예산 항목"을 고른다(선택). 본인 부서 예산이 하나면 미리 골라져 있다. 금액은 안 보인다 |
| 결재자 | 변화 없음. 최종 승인하면 서버가 자동으로 집행액에 반영한다 |

## 4. 목표
1. **예산 라인 = (연도, 부서)**. 부서는 `Departments` 문서 ID로 묶고 이름은 사본으로 남긴다. 부서에 안 묶이는 비용을 위해 연도마다 **"전사 공통"** 라인 1개를 허용한다.
2. **모든 지출 생성 경로에 선택 필드 `budget_id`**: 수동 지출 등록, 지출결의서(결재) 최종 승인, 간이지출(→ 지출결의서로 올림). 서버가 지출 생성과 **같은 트랜잭션**에서 `Budgets/{id}.spent`를 올린다. 지출 1건당 한 번만(멱등).
3. **빼기**: 지출 삭제, 다른 예산으로 재배정, 배정 해제 때 정확히 올렸던 금액만큼 뺀다.
4. **집행률 = spent ÷ total_allocated**. 100%에서 자르지 않고 초과를 빨간색으로 보여준다(지금은 `Math.min(100, …)`로 초과가 숨는다 — `EnterpriseBudgetContent.tsx:38,90`).
5. **미배정 지출** 카드와 목록. 재무 권한자가 골라서 한 번에 배정한다. 이것이 기존 지출 **소급(백필)** 경로이기도 하다.
6. **출처 하나**: 예산은 `Budgets`, 집행 근거는 `Expenses`(각 지출의 `budget_id`·반영 금액). `BudgetAllocations`·`BudgetTransactions` 경로는 읽기 전용 조사 결과가 0건이면 정리한다(REVIEW Q5).

## 5. 범위
**포함(v1)**
- 예산 화면: 연도 선택, 전사·부서별 집행률, 초과 표시, 미배정 지출 카드·목록·배정.
- 예산 할당 모달: 부서를 `Departments`에서 고르기 + "전사 공통", 같은 (연도, 부서)면 **한도 수정**(새 카드가 또 생기지 않음).
- 입력 경로 3곳에 예산 선택: 결재 기안 모달(지출결의서), 지출 캘린더 수동 등록 모달, (서버만) 간이지출.
- 읽기 전용 조사 스크립트(현재 데이터 규모·옛 예산·고아 간이지출 수·집행액 정합).

**범위 밖(v1)**
- 결재 대기 금액의 **가점유**(commitment). 확정된 지출만 센다. `src/lib/finance/budgetEngine.ts`의 2단계 가점유는 호출 0건이고 클라이언트 SDK로 `Companies/**`에 쓰려 해서 규칙상 어차피 실패한다(`firestore.rules:5-8`) — 이번엔 건드리지 않는다.
- 예산 초과 **차단**. v1은 경고만(REVIEW Q2).
- 월 단위·계정과목 단위 예산, 예산 전용(부서 간 이동)·이월.
- 카드 1-클릭 지출결의 기안. 지금은 화면 상태만 바꾸고 토스트를 띄우는 **가짜**다(`src/app/[lang]/finance/cards/components/CardsContent.tsx:90-96`). 이 설계가 결재 문서에 `budget_id`를 열어 두므로 다음 배치에서 붙이기만 하면 된다(REVIEW Q8).
- 엔터프라이즈 자동전결(`Workflow_Docs`) 완료 시 지출 생성. 지금도 안 만든다(`approvalProcessing.ts:182-231`). v1은 자동전결에 예산 선택을 허용하지 않는다(400).
- 모바일 간이지출 화면의 예산 선택 칸. 서버는 받지만 화면은 v1에서 안 붙인다 → 미배정으로 들어가고 재무가 배정한다.
- 관리자앱(COBIL-admin) 변경. `Budgets`·`Expenses`·`BudgetTransactions`를 참조하는 코드 0건(2026-09-25 grep).

## 6. 성공 기준(측정 가능)
| # | 기준 | 확인 방법 |
|---|---|---|
| S1 | 예산을 고른 수동 지출 1건 등록 → 그 예산 `spent`가 정확히 금액만큼 증가, 같은 멱등키 재요청은 409이고 `spent` 변화 0 | 서비스 테스트 + Firestore 재조회 |
| S2 | 예산을 고른 지출결의서 최종 승인 → 지출 1건·전표 1건·`spent` 증가가 한 트랜잭션. 두 번째 승인 시도는 "이미 처리" 오류, `spent` 변화 0 | `approvalProcessing` 테스트(부수효과 0회 단언) |
| S3 | 결재선 없는 단순 결재로 승인된 지출결의서도 지출 문서가 생긴다 | 같은 테스트 |
| S4 | 반영된 지출 삭제 → `spent`가 반영액만큼 감소. 재배정 → 옛 예산 −, 새 예산 +, 합계 불변 | 원장 테스트 |
| S5 | 연도가 안 맞는 예산(12월 기안 → 1월 승인)은 승인을 막지 않고 미배정으로 남기며 사유를 기록 | 원장 테스트 |
| S6 | 예산 화면 GET 1회로 연도별 라인·전사 합계·미배정 합계가 오고, `canViewFinance` 없는 사용자는 403 | 라우트 테스트 |
| S7 | 할당·배정은 `canWriteFinance` 없으면 403이고 쓰기 0회. 회사 설정이 없을 때 사원도 통과하던 버그(`route.ts:85`)가 재현되지 않음 | 라우트 테스트 |
| S8 | 조사 스크립트 재실행 시 모든 예산에서 `spent == Σ 반영액` (드리프트 0) | `budget-census.mjs` 출력 |
| S9 | 브라우저 주행: 지출결의서 기안(예산 선택) → 승인 → 예산 화면 집행률이 0%가 아닌 값으로 바뀜, 스크린샷 | 배치 3 완료 조건 |
| S10 | `npm run harness` exit 0 | 하네스 |

## 7. 제약
- 쓰기는 전부 `/api/*` + firebase-admin. `Companies/**`는 클라이언트 쓰기 전면 거부(`firestore.rules:5-8`).
- Firestore `my-db-e82f3`를 COBIL-admin과 공유 → **규칙·인덱스 파일은 바꾸지 않는 설계**(rules-parity·indexes-parity 게이트). 새 조회는 단일 필드 조건만 써서 복합 인덱스가 필요 없게 한다.
- 날짜는 KST 달력 날짜. 연도 기본값은 `toKstDateString().slice(0,4)`(`src/lib/kst.ts:35`). 지금 코드의 `new Date().getFullYear()`(`route.ts:19,97`)는 서버(UTC)에서 돌아서 1월 1일 0~9시(KST)에는 **전년도**를 돌려준다.
- 금액은 원 단위 정수. 새 파일 200줄 이하(line-guard는 200줄 초과 파일 수 래칫), `t()` 필수, zod 스키마 선행(`src/validators/`).

## 8. 출처
- 코드 조사: 2026-09-25, 이 저장소 읽기 전용. 줄 번호는 SPEC §0 표.
- 문서 형식: `docs/design/leave/`, `docs/design/card-scraping/`.
