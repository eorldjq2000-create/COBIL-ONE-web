# PGR36-TCOL 이행 보고서

## 1. 개요 및 `owns` 파일 대조

- **목표**: 어느 시험 설정에도 잡히지 않던 실제 앱 시험 13개를 수집 대상으로 이동/연결하고, 수집 경로 게이트에서 `.agents/` 및 `node_modules` 잡음을 제외하여 기준선을 실제 앱 기준으로 재정립.
- **`owns` 범위 준수 확인**: 작업 중 수정/이동/생성된 모든 파일이 PLAN.md의 `owns` 목록 내에 100% 일치함을 확인 (범위 밖 수정 0건).

| 파일 경로 | 작업 내용 | `owns` 포함 여부 |
|---|---|---|
| `src/components/approval/__tests__/ApprovalAiBriefingCard.ui.test.tsx` | `git mv` 이동 및 import 경로 수정 | 일치 (`ApprovalAiBriefingCard.test.tsx` -> `.ui.test.tsx`) |
| `src/components/billing/__tests__/AutoPayConsentSection.ui.test.tsx` | `git mv` 이동, import 경로 및 i18n mock 보강 | 일치 (`AutoPayConsentSection.test.tsx` -> `.ui.test.tsx`) |
| `src/components/billing/__tests__/CheckoutConsentBox.ui.test.tsx` | `git mv` 이동, 소스 신규 규격(`refundAgreed`) 단언 동기화 | 일치 (`CheckoutConsentBox.test.tsx` -> `.ui.test.tsx`) |
| `src/components/common/confirm/__tests__/useConfirm.ui.test.tsx` | `git mv` 이동 및 import 경로 수정 | 일치 (`useConfirm.test.tsx` -> `.ui.test.tsx`) |
| `src/components/finance/journal/__tests__/EditDraftJournalModal.ui.test.tsx` | `git mv` 이동 및 import 경로 수정 | 일치 (`EditDraftJournalModal.test.tsx` -> `.ui.test.tsx`) |
| `src/components/finance/ledger/__tests__/EditCounterpartyModal.ui.test.tsx` | `git mv` 이동 및 import 경로 수정 | 일치 (`EditCounterpartyModal.test.tsx` -> `.ui.test.tsx`) |
| `src/components/layout/__tests__/AppRootShellMfaI18n.ui.test.tsx` | wrapper 파일을 실제 시험 본문으로 교체 (`.test.tsx` -> `.ui.test.tsx`) | 일치 |
| `src/components/seo/__tests__/JsonLd.ui.test.tsx` | `git mv` 이동 및 import 경로 수정 | 일치 (`JsonLd.test.tsx` -> `.ui.test.tsx`) |
| `vitest.config.mts` | `scripts/e2e/seed/**/*.test.ts` include 추가 | 일치 |
| `scripts/harness/test-collection-guard.mjs` | `.agents/`, `node_modules` 대상 제외 로직 추가 | 일치 |
| `scripts/harness/test-collection-guard.test.mjs` | 제외 규칙 self-test 추가 (테스트 항목 (e)) | 일치 |
| `scripts/harness/test-collection-baseline.json` | 475개 -> 4개로 기준선 재작성 | 일치 |
| `REPORT_PGR36-TCOL.md` | 결과 보고서 작성 | 일치 |

---

## 2. 컴포넌트 시험 8개 이동 및 실행 결과 원문

컴포넌트 폴더 내 8개 시험 파일을 `__tests__/<이름>.ui.test.tsx`로 이동하여 `vitest.ui.config.mts`(`src/components/**/__tests__/*.ui.test.tsx`) 수집 대상에 포함시켰습니다.

### 2.1 파일별 실행 결과

1. **`ApprovalAiBriefingCard.ui.test.tsx`**
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  19:59:16
   Duration  1.14s (transform 78ms, setup 0ms, import 191ms, tests 54ms, environment 713ms)
```

2. **`AutoPayConsentSection.ui.test.tsx`**
- **초기 실패 원인**: 컴포넌트 내부에서 `useLanguage()`(i18n 필수 규격)를 호출하는데, 단위 시험에서 함수 직접 호출 시 React context가 없어 `useContext` TypeError 발생.
- **수정 내용**: `AutoPayConsentSection.ui.test.tsx:5-7`에 `@/contexts/LanguageContext` mock(`useLanguage: () => ({ t: (k) => k })`) 주입.
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  20:00:48
   Duration  1.52s (transform 180ms, setup 0ms, import 488ms, tests 7ms, environment 844ms)
```

3. **`CheckoutConsentBox.ui.test.tsx`**
- **초기 실패 원인**: 소스 컴포넌트(`CheckoutConsentBox.tsx:19-25, 75-98`)에 청약철회/환불 규정 체크(`refundAgreed`)가 필수 보안/결제 방어로 추가되었으나, 과거 작성된 시험의 `expect(onChange).toHaveBeenCalledWith(...)` 단언에 해당 필드가 누락되어 발생.
- **수정 내용**: `CheckoutConsentBox.ui.test.tsx:105, 132`에 소스 실제 전달 인자(`refundAgreed: false`, `refundAgreed: true`)를 반영하여 단언 유지 및 소스 동작 일치화, `LanguageContext` mock 추가.
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  20:01:13
   Duration  1.19s (transform 140ms, setup 0ms, import 316ms, tests 6ms, environment 693ms)
```

4. **`useConfirm.ui.test.tsx`**
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:00:00
   Duration  1.15s (transform 168ms, setup 0ms, import 260ms, tests 10ms, environment 710ms)
```

5. **`EditDraftJournalModal.ui.test.tsx`**
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  20:00:06
   Duration  1.02s (transform 46ms, setup 0ms, import 163ms, tests 24ms, environment 668ms)
```

6. **`EditCounterpartyModal.ui.test.tsx`**
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  20:00:12
   Duration  1.12s (transform 46ms, setup 0ms, import 215ms, tests 17ms, environment 719ms)
```

7. **`AppRootShellMfaI18n.ui.test.tsx`**
- 기존의 wrapper import 파일(`import './AppRootShellMfaI18n.test'`)을 원본 시험 내용으로 교체하고 원본 `.test.tsx` 제거.
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  20:00:21
   Duration  3.00s (transform 798ms, setup 0ms, import 1.65s, tests 80ms, environment 1.01s)
```

8. **`JsonLd.ui.test.tsx`**
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  20:00:30
   Duration  964ms (transform 42ms, setup 0ms, import 65ms, tests 4ms, environment 716ms)
```

### 2.2 전체 `src/components` UI 테스트 스위트 일괄 실행
명령: `npx vitest run -c vitest.ui.config.mts src/components`
```
 Test Files  78 passed (78)
      Tests  258 passed (258)
   Start at  20:01:20
   Duration  128.49s (transform 4.91s, setup 0ms, import 31.61s, tests 10.43s, environment 69.92s)
```

---

## 3. `scripts/e2e/seed` 시험 2개 수집

- **수정**: `vitest.config.mts:10`의 include 배열에 `'scripts/e2e/seed/**/*.test.ts'` 추가.
- **실행 명령**: `npx vitest run scripts/e2e/seed`
- **실행 결과 원문**:
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

 Test Files  2 passed (2)
      Tests  7 passed (7)
   Start at  20:01:55
   Duration  227ms (transform 46ms, setup 0ms, import 89ms, tests 15ms, environment 0ms)
```

---

## 4. `packages/core` 확인 결과

- **실행 명령**: `npx vitest run -c packages/core/vitest.config.mts packages/core/src/core.test.ts`
- **실행 결과 원문**:
```
 RUN  v4.1.12 A:/lanes/pgr36-tcol

No test files found, exiting with code 1

filter: packages/core/src/core.test.ts
include: src/**/*.test.ts
exclude:  **/node_modules/**, **/.git/**
```
- **원인 분석**:
  - `packages/core/vitest.config.mts`의 include는 `src/**/*.test.ts`로 정의되어 있습니다.
  - 저장소 루트(`A:/lanes/pgr36-tcol`)에서 `-c packages/core/vitest.config.mts`를 실행하면 vitest root가 저장소 루트가 되어, `packages/core/src/core.test.ts`가 탐색되지 않고 루트 `src/**/*.test.ts`를 실행하려 시도합니다.
  - 별도 옵션 `--root packages/core`를 줄 경우에만 `packages/core/src/core.test.ts`가 11 passed로 동작합니다 (`npx vitest run --root packages/core -c vitest.config.mts`).
- **판정**:
  - PLAN.md 3번 지침: `"npx vitest run -c packages/core/vitest.config.mts 가 core.test.ts 를 실제로 도는지 확인하고 원문을 REPORT 에. 돌면 4번 게이트의 설정 목록에 packages/core/vitest.config.mts 를 추가한다."`
  - 확인 결과 루트 실행 시 `core.test.ts`가 돌지 않으므로, 4번 게이트(`scripts/harness/test-collection-guard.mjs`)의 설정 목록(`VITEST_CONFIGS`)에 추가하지 않았습니다.

---

## 5. 수집 경로 게이트 (`test-collection-guard`) 및 기준선 갱신

1. **게이트 코드 수정 (`scripts/harness/test-collection-guard.mjs`)**:
   - `isTargetTestFile` 함수에 `.agents/` 시작 경로 및 `node_modules` 포함 경로 제외 로직 추가.
2. **Self-test 보강 (`scripts/harness/test-collection-guard.test.mjs`)**:
   - `(e) isTargetTestFile & findUncollected: .agents/ 및 node_modules 경로는 대상에서 제외` 테스트 케이스 추가.
   - 실행 결과: 6개 테스트 전체 통과 (0 fail).
```
▶ test-collection-guard pure unit tests
  ✔ (a) findUncollected: 수집 목록에 없는 파일만 돌려준다 (\와 /, 드라이브 문자 대소문자 정규화) (0.6058ms)
  ✔ (d) findUncollected: .test.mjs, .test.js 등 스크립트 시험은 대상에서 제외 (.test.ts/tsx, .spec.ts/tsx 만) (1.1168ms)
  ✔ (e) isTargetTestFile & findUncollected: .agents/ 및 node_modules 경로는 대상에서 제외 (0.1567ms)
  ✔ (b) judge: 기준선에 있는 파일은 통과, 새 미수집 파일이 있으면 실패 및 메시지에 경로 포함 (0.2598ms)
  ✔ (c) judge: 기준선 파일이 수집/삭제되어 줄어들면 통과 및 "기준선에서 빼라" 안내 (0.1179ms)
✔ test-collection-guard pure unit tests (3.2548ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ duration_ms 6.9289
```
3. **기준선 파일 재작성 (`scripts/harness/test-collection-baseline.json`)**:
   - 기준선 항목 변화: **475개 → 4개**
   - 남은 미수집 파일 4개:
     1. `[id]/dispose/route.test.ts` (루트 잘못된 위치의 라우트 테스트)
     2. `depreciation/run/route.test.ts` (루트 잘못된 위치의 라우트 테스트)
     3. `packages/core/src/core.test.ts` (모노레포 하위 패키지)
     4. `tests/perf/perf-10k.spec.ts` (성능 부하 측정용 스펙)
4. **게이트 실행 결과**:
```
[Test Collection] PASS: 미수집 4개(기준선 4개)
```

---

## 6. 루트 엉뚱한 파일 2개 비교 (`git diff --no-index`)

PLAN.md 5번 지침에 따라 `[id]/dispose/route.test.ts`와 `depreciation/run/route.test.ts`의 소스 대조를 수행했습니다.

### 6.1 `[id]/dispose/route.test.ts`
- **비교 대상 경로**: `src/app/api/finance/fixed-assets/[id]/dispose/`
- **조사 결과**: 해당 디렉터리 내에 `route.ts`, `depreciationRun.test.ts`, `disposal.test.ts`는 존재하나 `route.test.ts` 파일은 존재하지 않음.
- **`git diff --no-index` 실행 결과**:
```
error: Could not access 'src/app/api/finance/fixed-assets/[id]/dispose/route.test.ts': No such file or directory
```
- **판정**: 중복 사본이 아니라, `src/app/api/finance/fixed-assets/[id]/dispose/route.ts`에 대한 단위 테스트가 루트 폴더에 잘못된 상대 경로로 커밋되어 방치된 상태임. PLAN 지침에 따라 파일 삭제/이동 없이 보존함.

### 6.2 `depreciation/run/route.test.ts`
- **비교 대상 경로**: `src/app/api/finance/fixed-assets/depreciation/run/`
- **조사 결과**: 해당 디렉터리 내에 `route.ts`는 존재하나 `route.test.ts` 파일은 존재하지 않음.
- **`git diff --no-index` 실행 결과**:
```
error: Could not access 'src/app/api/finance/fixed-assets/depreciation/run/route.test.ts': No such file or directory
```
- **판정**: 중복 사본이 아니라, `src/app/api/finance/fixed-assets/depreciation/run/route.ts`에 대한 단위 테스트가 루트 폴더에 잘못된 상대 경로로 생성된 상태임. PLAN 지침에 따라 파일 삭제/이동 없이 보존함.

---

## 7. `verify` 전체 명령 실행 결과

```
npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/components && npx vitest run scripts/e2e/seed && node scripts/harness/test-collection-guard.test.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
```

- `npx tsc --noEmit`: **Exit code 0** (0 errors)
- `npx vitest run -c vitest.ui.config.mts src/components`: **Exit code 0** (78 test files passed, 258 tests passed)
- `npx vitest run scripts/e2e/seed`: **Exit code 0** (2 test files passed, 7 tests passed)
- `node scripts/harness/test-collection-guard.test.mjs`: **Exit code 0** (6 tests passed, 0 fail)
- `node scripts/harness/test-collection-guard.mjs`: **Exit code 0** (`PASS: 미수집 4개(기준선 4개)`)
- `node scripts/harness/modal-portal-guard.mjs`: **Exit code 0** (`PASS: 1404 files scanned, 0 unportaled modal elements`)
- `node scripts/harness/view-inline-guard.mjs`: **Exit code 0** (`PASS: 0 violations found`)

전체 검증 게이트 **모두 exit 0 정상 통과**했습니다.
