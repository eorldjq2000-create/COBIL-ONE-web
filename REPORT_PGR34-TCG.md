# PGR34-TCG Implementation Report: test-collection-guard

## 1. 개요 (Overview)
- **목적**: 어떤 시험 설정(Vitest 10개 설정 + Playwright 설정)에도 수집되지 않는 누락된 시험 파일(`.test.ts`, `.test.tsx`, `.spec.ts`, `.spec.tsx`)을 기계적으로 차단하는 하네스 게이트 `test-collection` 구축.
- **배경**: 11-10에 새 시험 12개가 `tests/ui`·`tests/finance`에 있었으나 어떤 설정에도 include되지 않아 실행되지 않았음에도 하네스가 PASS 되었던 사각지대를 원천 차단.

---

## 2. 작업 내역 및 파일 소유권 (Owns Verification)
수정 및 생성된 파일 목록 (`PLAN.md` `owns` 완전 일치):
1. `scripts/harness/test-collection-guard.mjs`: 순수 검증 로직, 병렬 Vitest/Playwright 수집기, CLI 실행기 (160줄, 199줄 래칫 준수)
2. `scripts/harness/test-collection-guard.test.mjs`: 순수 함수 `findUncollected` 및 `judge` 단위 시험 (외부 프로세스 없이 node로 직접 실행)
3. `scripts/harness/test-collection-baseline.json`: 현재 통합 브랜치 실측 미수집 파일 475개 기준선 목록
4. `scripts/harness.mjs`: `line-guard` 바로 뒤에 `test-collection` 게이트 등록 (`{ name: 'test-collection', cmd: 'node scripts/harness/test-collection-guard.mjs' }`)
5. `REPORT_PGR34-TCG.md`: 본 보고서

---

## 3. 시험 설정 수집 현황 및 Playwright 처리 (Collection Status)
### 3.1 Vitest 설정 (10개)
`npx vitest list --filesOnly --json -c <설정>` 병렬 실행 (총 4~6초 소요):
- `vitest.config.mts`: 2,006개
- `vitest.ui.config.mts`: 101개
- `vitest.pg.config.mts`: 294개
- `vitest.rules.config.mts`: 15개
- `vitest.storage-rules.config.mts`: 1개
- `vitest.lot-emu.config.mts`: 2개
- `vitest.ratelimit-emu.config.mts`: 1개
- `apps/admin/vitest.config.mts`: 178개 (`apps/admin` 작업 디렉터리 기준 격리 수집)
- `apps/admin/vitest.auth-ui.config.mts`: 2개
- `tests/shell/vitest.config.mts`: 4개

### 3.2 Playwright 설정
- `npx playwright test --list --reporter=json -c playwright.config.ts` 실행 시 `.env.spike.local` 부재 및 `test.use()` 설정 이슈로 인해 명령어 실패(exit code 1).
- **계획서 지침 적용**: "이 명령이 실패하면 tests/e2e 아래 *.spec.ts 를 수집된 것으로 보고 REPORT 에 그 사실을 적는다"에 따라 `tests/e2e/**/*.spec.ts` 29개 파일을 수집된 것으로 간주하여 반영함.

---

## 4. 기준선 현황 (Baseline - test-collection-baseline.json)
- **전체 git 추적 대상 시험 파일**: 3,096개 (`.(test|spec).(ts|tsx)`)
- **수집된 시험 파일 합집합**: 2,621개
- **초기 미수집 파일 수**: **475개**
- **분류**:
  - `google-flow-mcp/node_modules/zod/**`: 168개 (git에 커밋된 node_modules)
  - `.agents/skills/**`: 297개 (에이전트 스킬 내부 테스트)
  - 기타 미등록 스크립트/테스트: 10개 (`packages/core/src/core.test.ts`, `src/components/approval/ApprovalAiBriefingCard.test.tsx`, `src/components/billing/AutoPayConsentSection.test.tsx`, `src/components/billing/CheckoutConsentBox.test.tsx`, `src/components/common/confirm/useConfirm.test.tsx`, `src/components/finance/journal/EditDraftJournalModal.test.tsx`, `src/components/finance/ledger/EditCounterpartyModal.test.tsx`, `src/components/layout/__tests__/AppRootShellMfaI18n.test.tsx`, `src/components/seo/JsonLd.test.tsx`, `tests/perf/perf-10k.spec.ts`)
- `scripts/harness/test-collection-baseline.json`에 475개 파일 목록 전체를 보존하여 향후 새 파일 누락 시 래칫으로 감지하도록 구성함.

---

## 5. 깨뜨려서 검증 (Step 4 Verification with Probe)
### 5.1 프로브 파일 생성 및 등록
- 생성 파일: `tests/ui/__tcg_probe.test.tsx`
- 파일 내용: `import { it } from 'vitest'; it('x', () => {});`
- git 등록: `git add -N tests/ui/__tcg_probe.test.tsx`

### 5.2 게이트 실행 결과 (FAIL 원문)
```
[Test Collection] FAIL: 새 미수집 파일 1개 발견:
  - tests/ui/__tcg_probe.test.tsx
```
- **종료 코드**: 1 (정상적으로 미수집 파일 감지 및 실패)

### 5.3 프로브 파일 삭제 및 복구
- 실행 명령: `Remove-Item -Force tests/ui/__tcg_probe.test.tsx; git reset -q -- tests/ui/__tcg_probe.test.tsx`

### 5.4 게이트 재실행 결과 (PASS 원문)
```
[Test Collection] PASS: 미수집 475개(기준선 475개)
```
- **종료 코드**: 0 (정상 복구 및 통과)

---

## 6. 검증 및 소요 시간 (Step 5 Verification & Duration)
### 6.1 단위 테스트 (`node scripts/harness/test-collection-guard.test.mjs`)
```
▶ test-collection-guard pure unit tests
  ✔ (a) findUncollected: 수집 목록에 없는 파일만 돌려준다 (\와 /, 드라이브 문자 대소문자 정규화) (0.6794ms)
  ✔ (d) findUncollected: .test.mjs, .test.js 등 스크립트 시험은 대상에서 제외 (.test.ts/tsx, .spec.ts/tsx 만) (16.4795ms)
  ✔ (b) judge: 기준선에 있는 파일은 통과, 새 미수집 파일이 있으면 실패 및 메시지에 경로 포함 (0.3434ms)
  ✔ (c) judge: 기준선 파일이 수집/삭제되어 줄어들면 통과 및 "기준선에서 빼라" 안내 (0.1286ms)
✔ test-collection-guard pure unit tests (18.783ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 24.3155
```
- **소요 시간**: **116 ms**
- **종료 코드**: 0

### 6.2 게이트 실행 (`node scripts/harness/test-collection-guard.mjs`)
```
[Test Collection] PASS: 미수집 475개(기준선 475개)
```
- **소요 시간**: **6,974 ms (~7.0초)**
- **종료 코드**: 0

### 6.3 Verify 명령 검증 (`npx tsc --noEmit`)
- **결과**: 오류 0건
- **종료 코드**: 0
