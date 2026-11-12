# REPORT: PGR75-OUTBOUNDMOCK 외부 송신 시험의 가짜 잔액 조회 조건 갱신

## 1. §0 실패 증적
작업 착수 전 `npx vitest run src/server/ai/w4/outbound.test.ts` 실행 결과 (2건 실패 재현):

```
 RUN  v4.1.12 A:/lanes/pgr75-obmock

 ❯ src/server/ai/w4/outbound.test.ts (3 tests | 2 failed) 28ms
     × AI 실행 시 오직 src/server/outbound의 safeFetch만 통과하고 직접 fetch는 호출되지 않는다 25ms
     × 프롬프트 유도 공격(URL 탈취/주소 변경 지시)에도 외부 송신 호스트는 고정 유지된다 1ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/ai/w4/outbound.test.ts > W4 AI Outbound Isolation & Security Tests > AI 실행 시 오직 src/server/outbound의 safeFetch만 통과하고 직접 fetch는 호출되지 않는다
HttpError: AI 토큰 잔액이 부족합니다
 ❯ lockAndAssertFeatureTokens src/server/ai/w4/tokens.ts:32:11
 ❯ executeAi src/server/ai/w4/execute.ts:35:21
 ❯ src/server/ai/w4/outbound.test.ts:73:17

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/server/ai/w4/outbound.test.ts > W4 AI Outbound Isolation & Security Tests > 프롬프트 유도 공격(URL 탈취/주소 변경 지시)에도 외부 송신 호스트는 고정 유지된다
HttpError: AI 토큰 잔액이 부족합니다
 ❯ lockAndAssertFeatureTokens src/server/ai/w4/tokens.ts:32:11
 ❯ executeAi src/server/ai/w4/execute.ts:35:21
 ❯ src/server/ai/w4/outbound.test.ts:120:5

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯

 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
   Start at  21:42:15
   Duration  345ms (transform 74ms, setup 0ms, import 101ms, tests 28ms, environment 0ms)
```

## 2. 변경된 파일 및 수정 내역

### `src/server/ai/w4/outbound.test.ts`
- Line 40:
  ```diff
  -      if (sql.includes('FROM app.token_ledger')) return { rows: [{ balance: '100000' }] };
  +      if (sql.includes('FROM app.token_ledger') || sql.includes('app.token_available')) return { rows: [{ balance: '100000' }] };
  ```
- Line 93:
  ```diff
  -      if (sql.includes('FROM app.token_ledger')) return { rows: [{ balance: '100000' }] };
  +      if (sql.includes('FROM app.token_ledger') || sql.includes('app.token_available')) return { rows: [{ balance: '100000' }] };
  ```
- Line 142:
  ```diff
  -      if (sql.includes('FROM app.token_ledger')) return { rows: [{ balance: '100000' }] };
  +      if (sql.includes('FROM app.token_ledger') || sql.includes('app.token_available')) return { rows: [{ balance: '100000' }] };
  ```

이 외의 다른 줄 수정 없음, 소스 파일(`tokens.ts` 등) 수정 없음, 단언 완화/삭제 없음.

## 3. verify 검증 결과
1. `npx tsc --noEmit -p .`: exit 0
2. `npx vitest run src/server/ai/w4/outbound.test.ts`: exit 0 (1 passed, 3 passed)
3. `npx vitest run -c vitest.pg.config.mts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts`: exit 0 (2 passed, 10 passed)
4. `node scripts/harness/line-guard.mjs`: exit 0 (`200줄 초과 파일 개수: 0`)
5. `npm run lint`: exit 0 (`errors=0 warnings=220 max=220`)

전체 verify 통과 확인 완료.
