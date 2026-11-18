# REPORT: PGR101-MANUALAUTH

## 1. 개요 및 목적
5개 파일에서 v2 API를 전역 fetch로 호출하며 토큰과 회사 헤더를 수동으로 조합하던 코드를 제거하고, 공통 `v2AuthFetch`를 사용하도록 표준화하였습니다. 'COMP_01', 'COMP-A' 등 가짜 회사 기본값 및 localStorage 토큰 대체 로직을 완전히 제거하였습니다.

---

## 2. §0 사전 실패 검증 출력 (`src/hooks/__tests__/useVisionFeedback.auth.test.ts`)
수정 전 신규 테스트 작성 후 실행 결과 (§1 적용 전 실패 확인):

```
 RUN  v4.1.12 A:/lanes/pgr101-manualauth

(node:33264) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/hooks/__tests__/useVisionFeedback.auth.test.ts (2 tests | 1 failed) 18ms
     × VF2 세션 없음 4ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/hooks/__tests__/useVisionFeedback.auth.test.ts > useVisionFeedback auth headers > VF2 세션 없음
AssertionError: expected 'Bearer tok-ls' to be null

- Expected:
null

+ Received:
"Bearer tok-ls"

 ❯ src/hooks/__tests__/useVisionFeedback.auth.test.ts:88:42
     86|     const [, init] = fetchMock.mock.calls[0];
     87|     const headers = new Headers(init?.headers);
     88|     expect(headers.get('Authorization')).toBeNull();
       |                                          ^
     89|     expect(headers.get('x-company-id')).toBeNull();
     90|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)
   Start at  21:46:51
   Duration  1.61s (transform 57ms, setup 0ms, import 305ms, tests 18ms, environment 1.10s)
```

---

## 3. §1 파일 수정 및 수동 인증 잔재 검색 검증

### 변경 파일 목록 (`owns` 범위 내)
1. `src/components/dashboard/ai-search/useAiSearchSubmit.ts`
   - `getAccessToken` import 제거 및 `v2AuthFetch` 도입
   - 'COMP_01' fallback 제거 (`const company_code = options.appUser?.company_code`)
   - 수동 `token` 및 `Authorization` 헤더 제거
   - `fetch('/api/v2/ai/execute')` -> `v2AuthFetch('/api/v2/ai/execute')`
2. `src/components/finance/yearClose/useYearClose.ts`
   - `v2AuthFetch` 도입 및 불필요한 `currentUser` 구조분해 제거
   - `fetchStatus`, `mutatePeriod` 내 수동 `getIdToken()` 및 `Authorization` 헤더 제거
   - `fetch('/api/v2/finance/periods')` -> `v2AuthFetch('/api/v2/finance/periods')`
3. `src/hooks/finance/useFinancialStatements.ts`
   - `v2AuthFetch` 도입 및 불필요한 `currentUser` 제거
   - 수동 `getIdToken()` 및 `Authorization` 헤더 제거
   - `fetch('/api/v2/finance/statements...')` 3개 호출 -> `v2AuthFetch`
4. `src/hooks/useVisionFeedback.ts`
   - `getAccessSession` 및 `localStorage` fallback 로직 전면 제거
   - 'COMP-A' fallback 제거 (`const company_code = appUser?.company_code`)
   - `fetch('/api/v2/r/ai-feedbacks')` -> `v2AuthFetch('/api/v2/r/ai-feedbacks')` (수동 Authorization 제거)
5. `src/components/settings/tabs/DataExportCard.tsx`
   - `getAccessToken` import 제거 및 `v2AuthFetch` 도입
   - 수동 `token` 및 `Authorization` 헤더 블록 제거
   - `fetch('/api/v2/exports...')` -> `v2AuthFetch('/api/v2/exports...')`
6. `src/hooks/__tests__/useVisionFeedback.auth.test.ts`
   - VF1 (세션 정상 시 토큰 및 x-company-id 전달) & VF2 (세션 부재 시 Authorization 및 x-company-id null 전달) 계약 테스트 작성

### §1 grep 검증 결과
명령어:
```bash
git grep -nE "getIdToken|getAccessToken|getAccessSession|localStorage|Authorization|COMP_01|COMP-A" \
  src/components/dashboard/ai-search/useAiSearchSubmit.ts \
  src/components/finance/yearClose/useYearClose.ts \
  src/hooks/finance/useFinancialStatements.ts \
  src/hooks/useVisionFeedback.ts \
  src/components/settings/tabs/DataExportCard.tsx
```
출력:
```
(출력 없음 - 0건 일치, exit code 1)
```

---

## 4. Verify 각 명령 포그라운드 실행 결과

| 검증 단계 | 명령어 | 결과 | 비고 |
| :--- | :--- | :---: | :--- |
| TypeScript | `npx tsc --noEmit -p .` | **PASS (exit 0)** | 오류 0건 |
| 훅 단위 테스트 | `npx vitest run src/hooks/__tests__/fu1LedgerJournal.test.ts src/hooks/__tests__/useVisionFeedback.auth.test.ts` | **PASS (exit 0)** | 2개 파일, 5개 테스트 통과 |
| 관련 UI 테스트 | `npx vitest run -c vitest.ui.config.mts src/components/dashboard src/components/settings src/app/[lang]/production/qc` | **PASS (exit 0)** | 10개 파일, 27개 테스트 통과 |
| Line Guard | `node scripts/harness/line-guard.mjs` | **PASS (exit 0)** | 200줄 초과 파일 0개 (기준선 0) |
| Direct Fetch Ratchet | `node scripts/harness/direct-fetch-ratchet.mjs` | **PASS (exit 0)** | 113개 <= 기준선 129개 |
| Client Secret Guard | `node scripts/harness/client-secret-guard.mjs` | **PASS (exit 0)** | 통과 |
| View Inline Guard | `node scripts/harness/view-inline-guard.mjs` | **PASS (exit 0)** | 통과 (0 violations) |
| Modal Portal Guard | `node scripts/harness/modal-portal-guard.mjs` | **PASS (exit 0)** | 통과 (1443 files scanned) |
| Lint | `npm run lint` | **PASS (exit 0)** | errors=0 warnings=217 (max=220) |
