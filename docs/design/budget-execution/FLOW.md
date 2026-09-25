# FLOW — 예산 집행률 살리기

> 화면 번호(W1~W5)는 WIREFRAME.md와 맞춘다. 서버 규칙은 SPEC.md §3~§5.

## 0. 부품 지도
> C4 Level 3 (Component) — MY-DB 안에서 지출이 예산에 닿는 모든 길. 굵은 화살표가 이번에 새로 생기거나 바뀌는 길.

```mermaid
flowchart LR
  subgraph 화면
    BS[W1 예산 화면<br/>EnterpriseBudgetContent]
    AF[W3 결재 기안 모달<br/>지출결의서]
    EA[W4 지출 캘린더<br/>수동 등록]
    MQ[모바일 간이지출]
    CC["카드 1-클릭 기안<br/>가짜 · v1 밖"]
  end
  subgraph API
    BG[/budget GET·POST/]
    BO[/budget/options/]
    BX[/budget/expenses/]
    BA[/budget/assign/]
    EX[/finance/expenses/]
    QE[/finance/quick-expense/]
    AP[/approval/approve/]
  end
  subgraph 서비스
    PP[budgetPosting<br/>planPosting·집계]
    BL[budgetLedger<br/>트랜잭션 읽기/쓰기]
    FS[FinanceService]
    AC[approvalCreation]
    APR[approvalProcessing]
  end
  B[(Budgets)]
  E[(Expenses)]
  A[(Approvals)]
  D[(Departments)]

  BS --> BG & BX & BA
  AF & EA --> BO
  BO --> D
  BO --> B
  AF ==>|budget_id| AP --> AC ==>|검증·저장| A
  AP --> APR ==>|최종 승인| BL
  EA ==>|budget_id| EX --> FS ==> BL
  MQ --> QE ==>|지출결의서로 상신| AC
  BA ==> BL
  BL --> PP
  BL ==>|spent ±| B
  BL ==>|budget_id·반영액| E
  BG --> B & E
  CC -.v1 밖.-> AP
```
클라이언트가 예산·지출 컬렉션을 직접 읽지 않는다(예산 화면 구독 2개 제거). 쓰기는 전부 서버.

## 1. 재무 담당자가 연도 예산을 정한다 (W1 → W2)
> C4 Level 3 (Component)

```mermaid
sequenceDiagram
  autonumber
  participant U as 재무 권한자
  participant UI as W2 할당 모달
  participant API as POST /api/finance/budget
  participant DB as Firestore
  U->>UI: 연도 2026, 부서 "영업팀"(Departments 목록) 또는 "전사 공통", 한도 50,000,000
  UI->>API: {type:'ALLOCATION', year, dept_id, total_allocated}
  API->>API: zod → checkWritePermission(canWriteFinance)
  Note over API: 권한 없음 403 · 쓰기 0회
  API->>DB: get Departments/{dept_id} (없으면 404)
  API->>DB: tx get Budgets/2026_{dept_id}
  alt 있음
    API->>DB: 한도 수정
  else 없음
    API->>DB: tx get Budgets where year=='2026' (옛 문서 이름 일치?)
    alt 옛 문서 있음
      API->>DB: 흡수(dept_id·branch 채움 + 한도)
    else 옛 문서 없음
      API->>DB: set Budgets/2026_{dept_id} {spent:0}
    end
  end
  API-->>UI: 200 {id, created, adopted} + WORM(before/after)
  UI-->>U: 토스트, 카드 목록 새로 고침(GET)
```

## 2. 직원이 지출결의서에 예산을 골라 올리고, 승인되면 집행률이 오른다 (W3) — **배치 3 완료 주행 경로**
> C4 Level 3 (Component)

```mermaid
sequenceDiagram
  autonumber
  participant S as 기안자
  participant F as W3 기안 모달
  participant O as GET /budget/options
  participant C as approvalCreation
  participant R as 결재자
  participant P as approvalProcessing (tx)
  participant L as budgetLedger
  S->>F: 양식 "지출결의서" 선택
  F->>O: year=KST 올해
  O-->>F: lines[{id,label}], suggested_id(내 부서 1개면)
  S->>F: 제목·금액(필수)·예산 항목(선택) → 상신
  F->>C: payload {doc_type:'지출결의서', amount, budget_id, idempotency_key}
  C->>C: 자동전결+예산 400 / 금액 없음 400 / 예산 없음·연도 다름 400
  C-->>F: 200 (Approvals에 budget_id·budget_label 저장)
  R->>P: 최종 승인
  P->>P: get 결재문서(상태 PENDING?) · 정책 · 결재권자
  P->>L: readBudgetForPosting (get Budgets/{id}) — 첫 쓰기보다 먼저
  L-->>P: plan = planPosting(예산, 오늘 KST, 금액)
  P->>P: update 결재문서 APPROVED
  P->>L: 지출 + 전표 + (plan 반영 시) spent += 금액
  alt 연도 불일치·예산 없음
    L-->>P: 지출은 미배정 + budget_skip_reason (승인은 성공)
  end
  Note over P: 두 번째 승인 시도 → "이미 처리 완료" · 쓰기 0회
```
- 결재선 없는 **단순 결재**도 같은 순서로 지출·전표·반영을 만든다(지금은 지출이 안 생김).
- 반려: 지출이 아직 없으므로 뺄 것도 없다.

## 3. 재무 담당자가 지출을 직접 등록한다 (W4)
```
지출 캘린더 > [지출 등록]
 └ ExpenseAddModal: 분류·내역명·금액·발생일·지점·비고 + [예산 항목](선택, options API)
    └ POST /api/finance/expenses {…, budget_id, idempotency_key}
       ├ budget_id 있고 canWriteFinance 없음 → 403, 쓰기 0회
       ├ 예산 없음 / 발생일 연도 ≠ 예산 연도 → 400 "예산 연도가 발생일과 다릅니다", 쓰기 0회
       ├ 멱등키 중복 → 409, spent 변화 0
       └ 200 (+over_budget이면 "예산 초과: 잔여 −1,200,000원" 경고 토스트)
```

## 4. 미배정 지출을 예산에 배정한다 — 소급(백필) 경로 (W1 → W5)
> C4 Level 3 (Component)

```mermaid
flowchart TD
  A[W1 미배정 지출 카드<br/>N건 · 합계] -->|배정하기| B[W5 미배정 목록<br/>GET /budget/expenses?unassigned=1]
  B --> C{행 선택 1~100건}
  C --> D[대상 예산 선택<br/>같은 연도 라인만]
  D --> E[POST /budget/assign]
  E -->|하나라도 draft·연도 불일치| F[400 · 쓰기 0회 · 문제 행 표시]
  E -->|권한 없음| G[403 · 쓰기 0회]
  E -->|성공| H[지출 N건 budget_id 기록<br/>예산 spent += 합계<br/>WORM 1건]
  H --> I[카드·집행률 새로 고침]
```

- 같은 화면에서 이미 배정된 지출도 라인 상세(W1 카드 클릭 → `?budget_id=`)에서 골라 **재배정·해제**할 수 있다: 옛 예산 −반영액, 새 예산 +금액.

## 5. 지출을 삭제한다
```
지출 캘린더 > 지출 행 [삭제] → DELETE /api/finance/expenses?id=
 └ tx: get 지출 → (budget_posted_amount > 0이면) get 예산 → delete 지출 → 예산 spent −= 반영액
```

## 6. 간이지출 (모바일)
```
모바일 대시보드 > 빠른 실행 [간이지출] → 금액·메모·영수증
 └ POST /api/finance/quick-expense
    └ (REVIEW Q3 A) createApprovalRequest(doc_type '지출결의서') → Approvals 1건
       └ 이후는 §2 승인 흐름과 동일. 예산 선택 칸은 v1에 없음 → 승인 후 미배정 → §4로 배정
```
- 지금은 `ApprovalDocs`(결재함이 안 읽는 곳)에 쓰여 영원히 draft로 남는다. 옛 draft는 조사 스크립트로 수만 세고 건드리지 않는다(REVIEW Q3).

## 7. 배포 순서
```
배치 1 착수 전: 조사 스크립트 1회 → 결과를 REVIEW에 붙이고 Q5 판정
배치 1 배포: 화면 GET 없이도 무해(새 API만 추가, 할당 판정 강화)
배치 2 배포: 쓰기 경로 반영 시작. 배포 직후 조사 스크립트 → drift 0 확인
배치 3 배포: 화면·선택 칸. 브라우저 주행(§2) 스크린샷
```
