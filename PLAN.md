---
intent: "PGR68-FU2TEST: fu2OpenItemAging.test.ts 가 끝난 뒤 React 갱신이 남아 'window is not defined' 처리 안 된 오류로 커버리지 게이트를 FAIL 시키는 것을 고친다"
risk: low
bundle: "깨끗한 체크아웃(노트북) 하네스가 이 오류로 매번 FAIL 이라 배포 판정을 막는다. 함께 묶을 계약은 모두 사장님 결정 대기"
owns:
  - src/hooks/__tests__/fu2OpenItemAging.test.ts
  - REPORT_PGR68-FU2TEST.md
owns_source: "클로드 조사: 노트북 하네스 2회(c08c7a67·851b2cf0) 모두 coverage 게이트에서 'ReferenceError: window is not defined'(react-dom-client.development.js:17920, scheduler performWorkUntilDeadline), 'This error originated in src/hooks/__tests__/fu2OpenItemAging.test.ts'. 시험 12516개는 전부 통과. 로그 A:/lanes/_rv/my-db-851b2cf0-20261112_0316.log."
tests_checked: "바뀌는 파일은 시험 파일 자체 하나. 대상 훅 src/hooks/useAgingChart.ts·src/hooks/finance/useLedgerAllocations.ts 는 수정 금지."
verify: npx vitest run src/hooks/__tests__/fu2OpenItemAging.test.ts --reporter=verbose > fu2.log 2>&1; r=$?; cat fu2.log; ! grep -q "Unhandled" fu2.log && [ $r -eq 0 ] && for i in 1 2 3 4 5; do npx vitest run src/hooks/__tests__/fu2OpenItemAging.test.ts > fu2.log 2>&1 || exit 1; ! grep -q "Unhandled" fu2.log || exit 1; done && rm -f fu2.log && npx tsc --noEmit -p . && npm run lint
attempt: 1
open:
  - none
---

# PGR68-FU2TEST 시험 끝난 뒤 남는 React 갱신 정리

## 확정 원인 (클로드 조사 끝 — 다시 조사하지 마라)
- `vitest.config.mts:9` environment 'node', 전역 globals 없음 → `@testing-library/react` 의 자동 cleanup 이 붙지 않는다. 이 파일은 `// @vitest-environment jsdom`(:1)만 쓴다.
- `src/hooks/__tests__/fu2OpenItemAging.test.ts:115-117` afterEach 는 `vi.restoreAllMocks()` 뿐이라 renderHook 으로 띄운 훅이 언마운트되지 않는다.
- `:133-147` 두 번째 시험은 `result.current.applyAllocations(...)` 를 `act` 없이 await 한다 — 훅 안의 상태 갱신이 시험 밖에서 예약되고, 파일이 끝나 jsdom 이 정리된 뒤 scheduler 가 실행하다 `window` 가 없어 터진다. 느린 기계(노트북)에서 매번 재현된다.

## 할 일
1. `:3` import 를 `import { renderHook, waitFor, act, cleanup } from '@testing-library/react';` 로 바꾼다.
2. `:115-117` afterEach 를 `afterEach(() => { cleanup(); vi.restoreAllMocks(); });` 로 바꾼다(cleanup 이 먼저).
3. `:136-142` `await result.current.applyAllocations('AR', [...])` 를 `await act(async () => { await result.current.applyAllocations('AR', [...]); });` 로 감싼다. 인자는 그대로.
4. verify 를 포그라운드로 끝까지 돌려 exit 0 확인. `REPORT_PGR68-FU2TEST.md` 에 바뀐 줄, verify 결과(6회 실행 모두 'Unhandled' 없음)를 적는다. owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR68-FU2TEST: fu2 시험 cleanup·act 로 남는 React 갱신 정리"`.

## 금지
- `fu2OpenItemAging.test.ts:122-131`·`:144-147` 의 기존 `expect` 삭제·완화 금지, `it.skip`·`it.todo` 금지, 시험 파일을 node 환경으로 바꾸기 금지.
- `vitest.config.mts`·`src/hooks/useAgingChart.ts`·`src/hooks/finance/useLedgerAllocations.ts` 수정 금지, `process.on('uncaughtException')`·`dangerouslyIgnoreUnhandledErrors` 로 오류 숨기기 금지.
- owns 밖 커밋 금지, 백그라운드 실행 금지, BOM 금지.
