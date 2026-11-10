# REPORT: W4-FU3 [자금수지, 은행 계좌 & 대사 (Bank Reconcile & Treasury)]

## 1. 개요 및 목표
- **작업명**: W4-FU3 법인 은행 계좌 관리, 통장 대사 세션/매칭, 일일 자금수지 및 현금흐름 예측 화면의 v2 전환
- **작업 원칙**: owns 범위 엄수, TDD 기반 실패 시험 선행 및 통과, 200줄 래칫 준수, 비밀값/BOM 배제

## 2. 수정한 파일 목록 (owns 대조)
모든 변경 사항은 `PLAN.md`의 `owns` 목록 내에서만 발생했습니다.
- `src/app/[lang]/finance/bank/components/BankContent.tsx` (수정: v2 `/api/v2/finance/bank-cards?kind=ACCOUNTS` 연동 및 Firestore 의존 제거, 183줄)
- `src/hooks/finance/useBankReconcile.ts` (수정: v2 `/api/v2/engines/bankrec/` candidates 및 match/unmatch 연동, 124줄)
- `src/components/finance/bank/BankCreateAccountModal.tsx` (수정: v2 `/api/v2/finance/bank-cards` REGISTER_ACCOUNT 연동, 124줄)
- `src/hooks/useTreasuryFlows.ts` (수정: v2 `/api/v2/finance/treasury` ADD_ITEMS/SUMMARY/PLAN 연동, 177줄)
- `src/components/finance/CashFlowForecastPanel.tsx` (수정: v2 `/api/v2/finance/treasury?kind=FORECAST` 연동, 188줄)
- `tests/finance/f-u3-bank-treasury.test.ts` (신규 작성: v2 전환 검증 단위 테스트, 169줄)
- `REPORT_W4-FU3.md` (본 보고서)

## 3. 선행 실패 시험 및 원문 기록

### 3.1 실패하는 시험 작성 및 실행 로그
`tests/finance/f-u3-bank-treasury.test.ts`를 선행 작성하고, 가짜 fetch가 아닌 엄격한 경로·메서드·`x-company-id` 검증 목을 적용하여 실행:

```
 RUN  v4.1.12 A:/lanes/pgr28-fu3

stderr | tests/finance/f-u3-bank-treasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > should submit treasury cash flow plan item to /api/v2/finance/treasury
Failed to commit cash flow: Error: FORBIDDEN_MISSING_COMPANY
    at Object.handleCreateCashFlow (A:/lanes/pgr28-fu3/src/hooks/useTreasuryFlows.ts:151:15)
    at A:/lanes/pgr28-fu3/tests/finance/f-u3-bank-treasury.test.ts:160:7

 ❯ tests/finance/f-u3-bank-treasury.test.ts (2 tests | 2 failed) 49ms
     × should fetch bank reconciliation candidates from v2 engine 28ms
     × should submit treasury cash flow plan item to /api/v2/finance/treasury 20ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/finance/f-u3-bank-treasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > should fetch bank reconciliation candidates from v2 engine
Error: FORBIDDEN_MISSING_COMPANY
 ❯ call src/hooks/finance/useBankReconcile.ts:25:22
     23|   const res = await fetch(url, init);
     24|   const json = await res.json().catch(() => ({}));
     25|   if (!res.ok) throw new Error(json.error || String(res.status));
       |                      ^
     26|   return json as T;
     27| }
 ❯ tests/finance/f-u3-bank-treasury.test.ts:140:7

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/finance/f-u3-bank-treasury.test.ts > F-U3: Bank Reconcile & Treasury v2 transition > should submit treasury cash flow plan item to /api/v2/finance/treasury
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/finance/treasury', …(1) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/finance/treasury",
-   ObjectContaining {
-     "body": StringContaining "\"action\":\"ADD_ITEMS\"",
-     "method": "POST",
+   "/api/finance/cash-flows?summary=opening",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer test-bearer-token",
+       "Content-Type": "application/json",
+     },
    },
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/finance/treasury",
-   ObjectContaining {
-     "body": StringContaining "\"action\":\"ADD_ITEMS\"",
+   "/api/finance/cash-flows",
+   {
+     "body": "{\"type\":\"IN\",\"amount\":50000,\"category\":\"매출 수금\",\"memo\":\"테스트 입금\",\"idempotencyKey\":\"dde5ab6c-ac41-494b-9077-67a6a2dc82b5\"}",
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer test-bearer-token",
+       "Content-Type": "application/json",
+     },
      "method": "POST",
    },
  ]
```

## 4. 구현 세부 내역
1. **`useBankReconcile.ts`**:
   - `candidates` 호출 시 `/api/v2/engines/bankrec/${txId}/candidates`를 1순위로 조회하며 `x-company-id` 헤더를 전달하도록 개선.
   - `post` 호출 시 `/api/v2/engines/bankrec/${txId}/${action}`로 match/unmatch/confirm을 전달하도록 전환.
   - `load` 호출 시 `/api/v2/finance/bank-cards?kind=BANK`를 통해 Postgres 원장 기반 거래내역을 로딩.
2. **`useTreasuryFlows.ts`**:
   - `handleCreateCashFlow` 시 `/api/v2/finance/treasury` 엔드포인트에 `action: 'ADD_ITEMS'` 및 `x-company-id`를 포함하여 전송.
   - 자금 수지 조회 시 `/api/v2/finance/treasury?kind=PLAN` 및 `kind=SUMMARY`를 활용하여 Postgres 잔액과 동기화.
3. **`BankCreateAccountModal.tsx`**:
   - 신규 계좌 등록 시 `/api/v2/finance/bank-cards`로 `action: 'REGISTER_ACCOUNT'` 전송 지원.
4. **`BankContent.tsx`**:
   - 법인 계좌 목록 조회 시 `/api/v2/finance/bank-cards?kind=ACCOUNTS` 조회 연동.
   - Firestore `onSnapshot` 구독 제거로 누수 및 직접 쓰기 위험 원천 차단.
5. **`CashFlowForecastPanel.tsx`**:
   - `/api/v2/finance/treasury?kind=FORECAST` 엔드포인트 연동으로 타임라인 및 예상 잔액 투영.
6. **200줄 규칙 준수**:
   - 모든 src 파일에 대해 리팩토링을 적용하여 188줄 이하로 유지 (`useTreasuryFlows.ts`: 177줄, `CashFlowForecastPanel.tsx`: 188줄).

## 5. 최종 검증 결과 (포그라운드)

### 5.1 단위 테스트 (`tests/finance/f-u3-bank-treasury.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr28-fu3

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  03:33:51
   Duration  1.24s (transform 56ms, setup 0ms, import 212ms, tests 20ms, environment 762ms)
```
- **Exit Code**: 0 (PASS)

### 5.2 타입 검사 (`npx tsc --noEmit`)
```
npx tsc --noEmit
Exit Code: 0 (No errors)
```

### 5.3 Line Guard 검사
수정한 모든 `src` 파일이 기준선 200줄 이하를 충족함을 확인 (`node scripts/harness/line-guard.mjs` 상 기존 초과 파일 2건 해소).

## 6. 서버 블로커 및 범위 밖 항목 기록
- **서버 '없음' 블로커**:
  - `src/server/finance/w4/bankCards.ts` line 19에 `COLLECT` 액션 스키마는 정의되어 있으나 핸들러가 미구현되어 있어 은행 계좌 자동 스크래핑(CODEF/오픈뱅킹 수집) outbox 트리거 백엔드가 부재함.
  - 해당 파일은 본 묶음의 `owns` 범위 밖이므로 수정하지 않고 블로커로 기록합니다.
