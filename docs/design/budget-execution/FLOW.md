# FLOW — 예산 집행률 살리기 (부서 예산 × 전표 실적)

> 화면 번호(W1~W5, W2-a)는 WIREFRAME.md와 맞춘다. 서버 규칙은 SPEC.md §2~§7. **2026-09-26 확정안 기준 개정**(이전판 git `f18fb3d6`).

## 0. 부품 지도
> C4 Level 3 (Component) — MY-DB 안에서 지출이 전표가 되고, 전표가 예산 실적이 되는 모든 길. 굵은 화살표가 이번에 새로 생기거나 바뀌는 길.

```mermaid
flowchart LR
  subgraph 화면
    BS[W1 예산 화면<br/>EnterpriseBudgetContent]
    AF[W3 결재 기안 모달<br/>지출결의서]
    MQ[W4 모바일 간이지출]
    CC[카드 1-클릭 청구]
    EC[지출 캘린더<br/>재무 직접 등록]
  end
  subgraph API
    BG[/budget GET·POST/]
    BP[/budget/policy/]
    BE[/budget/entries/]
    QE[/finance/quick-expense/]
    AP[/approval/approve/]
    CL[/finance/cards/claim/]
    EX[/finance/expenses/]
  end
  subgraph 서비스
    BC[budgetControl<br/>순수 집계·판정·부서 규칙]
    BA[budgetActuals<br/>읽기·보기 범위]
    GT[expenseBudgetGate<br/>기안 판정·알림]
    QX[quickExpense]
    AC[approvalCreation]
    APR[approvalProcessing]
    FS[FinanceService<br/>+expenseJournal]
  end
  B[(Budgets)]
  J[(JournalEntries)]
  S[(Settings/budget_policy)]
  D[(Departments)]
  A[(Approvals)]

  BS --> BG & BP & BE
  AF & MQ --> BP
  BG & BE --> BA --> BC
  BA --> B & J & S & D
  AF ==>|date·department_id| AP --> AC ==> GT
  CL --> AC
  GT --> BC
  AC ==>|department_id·budget_check| A
  AP --> APR ==>|최종 승인| FS
  MQ ==> QE --> QX
  QX ==>|바로 등록| FS
  QX ==>|기준 초과| AC
  EC ==> EX --> FS
  FS ==>|전표 + department_id| J
  APR & QX & EX -.커밋 뒤.-> GT
  BE ==>|재배정·사후 검토| J
```
클라이언트는 예산·지출·전표를 직접 읽지 않는다(예산 화면 onSnapshot 2개 제거). 실적은 저장하지 않고 매번 전표에서 계산한다 — 옮기기·날짜 수정·예산 추가가 자동 반영된다.

## 1. 재무 담당자가 연도 예산을 정한다 (W1 → W2)
> C4 Level 3 (Component)

```mermaid
sequenceDiagram
  autonumber
  participant U as 재무 쓰기 권한자
  participant UI as W2 할당 모달
  participant G as GET /budget?year=2025
  participant API as POST /api/finance/budget
  participant DB as Firestore
  U->>UI: 연도 2026, 부서 "영업부"(policy.me 목록) 또는 "전사 공통"
  opt 작년 불러오기
    UI->>G: 2025 라인·계정 실적
    G-->>UI: 한도 = 작년 한도 또는 작년 실적, 계정 한도 복사
  end
  U->>UI: 연 한도 50,000,000 · 차단 110% · 접대비(813) 월 2,000,000
  UI->>API: {type:'ALLOCATION', year, dept_id, total_allocated, block_from_pct, account_limits}
  API->>API: zod → checkWritePermission(canWriteFinance) → 계정 한도가 통제 계정인지
  Note over API: 권한 없음 403 · 비통제 계정 400 · 쓰기 0회
  API->>DB: tx get Departments/{dept_id} (없으면 404)
  API->>DB: tx get Budgets/2026_{dept_id}
  alt 있음
    API->>DB: 한도·차단·계정 한도 전체 교체
  else 없음
    API->>DB: tx get Budgets where year=='2026' (같은 이름 옛 문서?)
    alt 옛 문서 있음
      API->>DB: 새 문서 생성 + 옛 문서 superseded_by
    else 없음
      API->>DB: set Budgets/2026_{dept_id}
    end
  end
  API-->>UI: 200 {id, created, adopted} + 커밋 뒤 WORM
  UI-->>U: 토스트, GET 다시
```

## 2. 직원이 지출결의서를 올리고, 승인되면 부서 × 계정 실적이 오른다 (W3) — **배치 4 완료 주행 경로**
> C4 Level 3 (Component)

```mermaid
sequenceDiagram
  autonumber
  participant S as 기안자(직원)
  participant F as W3 기안 모달
  participant P as GET /budget/policy
  participant C as approvalCreation + expenseBudgetGate
  participant R as 결재자 / 대표
  participant X as approvalProcessing (tx)
  participant N as 알림
  S->>F: 양식 "지출결의서"
  F->>P: me.departments
  P-->>F: 소속 1개면 자동(칸 숨김), 2개 이상이면 선택 칸
  S->>F: 제목·금액·계정 813·증빙일 2026-12-28(·부서) → 상신
  F->>C: payload {doc_type, amount, account_code, date, department_id?, idempotency_key}
  C->>C: 부서 결정(SPEC §3) · 날짜 검증 · 2026 영업부 라인 + 영업부 전표로 예상 %
  alt 차단 기준 이상 (지출 전 요청)
    C-->>F: 409 "예산 차단: 접대비 월 한도 112.0%(차단 110%)"
    F->>S: confirm "대표 승인 요청으로 상신할까요?"
    S->>F: 예
    F->>C: 같은 payload + budget_override_request:true
    C->>C: 결재선 맨 뒤에 대표 단계 + budget_override 기록
  else 80% 이상 / 100% 이상
    C-->>F: 200 + budget_check.level NOTIFY/WARN → 경고 토스트(저장됨)
  end
  C-->>F: 200 (Approvals에 department_id·date·budget_check)
  R->>X: 최종 승인 (예산으로 막지 않음)
  X->>X: 기존 읽기만 → 결재문서 APPROVED · 지출 · 전표(813 차변, date 2026-12-28, department_id)
  Note over X: 2027-01-05에 승인해도 전표 date가 2026 → 2026 예산에 잡힘
  X-->>N: 커밋 뒤 notifyBudgetCrossing (80%/100%를 처음 넘으면 부서장·임원·재무)
  Note over X: 두 번째 승인 시도 → "이미 처리 완료" · 쓰기 0회
```
- 2026년 영업부 예산이 없으면: 기안은 판정 없이 통과(막을 한도가 없다), 승인 후 전표는 영업부 꼬리표 + 미배정 사유 `NO_BUDGET_FOR_YEAR`. 나중에 2026 예산을 만들면 자동으로 그 라인 실적이 된다.
- 반려: 전표가 아직 없으므로 실적 변화 없음.

## 3. 카드 1-클릭 청구 (이미 쓴 돈)
```
카드 내역 > [지출결의 청구] → POST /api/finance/cards/claim (코드 변경 없음)
 └ createApprovalRequest(지출결의서, date=카드 사용일, account=가맹점 분류, {cardTransactionId})
    └ expenseBudgetGate kind=CARD, alreadySpent
       ├ 부서: 소속 1개 → 자동 / 0·2개 이상 → null(미배정, 재무가 W5에서 옮김)
       ├ 차단 기준 이상이어도 막지 않음 → budget_check.level = BLOCK_BYPASSED(ALREADY_SPENT)
       └ 이후 §2 승인 흐름과 같음(전표 date = 카드 사용일)
```

## 4. 간이지출 (W4, 모바일)
> C4 Level 3 (Component)

```mermaid
flowchart TD
  A[W4 간이지출<br/>금액·메모·영수증 필수·계정 기본 848·사용일·부서] --> B[POST /finance/quick-expense]
  B --> V{zod·영수증 주소·사용일 ≤ 오늘·부서 규칙}
  V -->|실패| X[400 · 쓰기 0회]
  V --> T[tx: get 멱등 로그 → get 월 누계]
  T -->|로그 있음| D0[200 duplicate · 쓰기 0회]
  T --> Q{금액 ≤ 건당 기준<br/>그리고 누계+금액 ≤ 월 기준}
  Q -->|예| DIR[지출 + 전표 POSTED·post_review PENDING<br/>+ 누계 + 멱등 로그]
  DIR --> N[커밋 뒤 알림 판정<br/>차단 없음·경고만]
  DIR --> OK1["200 mode DIRECT<br/>'등록됐습니다(재무 사후 검토)'"]
  Q -->|아니오 · 기준 0 포함| APV[tx 쓰기 0회 → createApprovalRequest<br/>지출결의서 · alreadySpent · idempotency 'quick-'+key]
  APV --> OK2["200 mode APPROVAL<br/>'결재로 올렸습니다'"]
  APV --> S2[이후 §2 승인 흐름 · 차단 없음]
```

## 5. 재무 담당자가 미배정·다른 부서 전표를 옮기고 간이지출을 검토한다 (W1 → W5)
> C4 Level 3 (Component)

```mermaid
flowchart TD
  A[W1 미배정 카드<br/>N건 · 합계 · 사유별] -->|옮기기| B[W5 목록<br/>GET /budget/entries?year&unassigned=1]
  A2[W1 부서 카드 클릭] --> B2[W5 라인 상세<br/>?department_id=]
  A3[W1 사후 검토 카드] --> B3[W5 사후 검토<br/>?post_review=1]
  B & B2 --> C{행 선택 1~100건}
  C --> D[대상 부서 선택<br/>전 부서 + 전사 공통 + 미배정으로]
  D --> E[POST /budget/entries action ASSIGN]
  E -->|하나라도 VOID·8xx 없음·범위 밖| F[400 · 쓰기 0회 · 문제 행 표시]
  E -->|재무 쓰기 권한 없음| G[403 · 쓰기 0회]
  E -->|성공| H[전표 department_id 변경 · WORM 1건]
  B3 --> R[행 선택 → action MARK_REVIEWED → post_review DONE]
  H & R --> I[GET 다시 · 실적은 계산값이라 즉시 반영]
```

## 6. 재무가 지출을 직접 등록·삭제한다 (지출 캘린더)
```
지출 캘린더 > [지출 등록] → POST /api/finance/expenses {…, idempotency_key, account_code?, department_id?}
 ├ canWriteFinance 없음 → 403, 쓰기 0회
 ├ tx: get 멱등 로그 → (부서 있으면) get Departments/{d} → set 지출(journal_id) · set 전표(EXPENSE_CALENDAR) · set 로그
 ├ 멱등키 중복 → 409, 쓰기 0회
 └ 200 → 커밋 뒤 알림 판정(차단 없음)
   (v1 화면은 계정·부서 칸이 없어 848·미배정으로 들어감 → §5에서 옮김)

지출 행 [삭제] → DELETE /api/finance/expenses?id=
 └ canWriteFinance → tx: get 지출 → get 전표(journal_id) → delete 지출 · 전표 status VOID
```

## 7. 배포 순서
```
배치 1(조회·설정 서버) + 배치 2(예산 화면) 함께 배포
  → 실적은 전표에서 바로 나온다. 이 시점엔 전표에 부서가 없어 대부분 "미배정(NO_DEPARTMENT)" — 정상.
  → 재무가 W5에서 옮기면 곧바로 부서 실적이 된다(소급 = 옮기기).
배치 3(쓰기 경로 서버) + 배치 4(입력 화면) 함께 배포
  → 배치 3만 먼저 나가면 소속 2개 이상 직원의 지출결의서·간이지출이 400(부서 선택 칸 없음). 반드시 같이.
  → 배포 뒤 FLOW §2 브라우저 주행 스크린샷.
```
