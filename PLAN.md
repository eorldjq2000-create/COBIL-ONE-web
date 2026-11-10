---
intent: "PGR42-HFIX — 합류 레인 pgr35-all(a49f7365) 하네스 실패 중 build·api-smoke·line-guard·kst-guard 4게이트를 고친다. 이 PC 는 스마트 앱 제어가 swc 네이티브를 막아 wasm 경로로 next.config 를 읽는데, 그 경로는 확장자 없는 상대 import 를 못 찾는다."
risk: low
bundle: "소형 보정 묶음 — build(설정 import 1줄), kst-guard(1줄), line-guard(파일 5개 분할)를 한 계약으로 묶었다."
owns:
  - "next.config.ts"
  - "src/lib/security/permissionsPolicy*"
  - "src/components/ehs/ReviewModal.tsx"
  - "src/lib/portal/client/portalApi.ts"
  - "src/lib/portal/client/portalApiDocs.ts"
  - "src/app/[lang]/portal/__tests__/portal_auth_shell*"
  - "src/app/[lang]/portal/__tests__/portal_summary*"
  - "src/app/[lang]/settings/__tests__/support_access*"
  - "src/lib/v2/__tests__/idem_b4*"
  - "src/app/driver/driverIsolation.test.ts"
  - "src/lib/config/nextConfigRoot.test.ts"
  - "src/lib/portal/client/portalApi.test.ts"
  - "REPORT_PGR42-HFIX.md"
owns_source: "클로드 확인(11-11 01:40). build 실패는 A:/lanes/_build35b.log:2 swc-win32 차단 경고 뒤 :7 'Cannot find module ...src/lib/security/permissionsPolicy imported from next.config.compiled.js' — 두 번 재현, 결정적. import 줄은 next.config.ts:3, 상수 파일 src/lib/security/permissionsPolicy.ts 는 2줄, 다른 사용처는 permissionsPolicy.test.ts:2 하나(git grep). tsconfig.json:9 allowJs true, :16 moduleResolution bundler. kst-guard 증가분은 src/components/ehs/ReviewModal.tsx:73 한 줄의 `{ reviewed_at: new Date().toISOString(), ...}` (scripts/harness/kst-guard.mjs:36-45 C 규칙: 한 줄 안 { 와 } 사이 toISOString). reviewed_at 은 timestamptz(0001_init.sql:2707)라 UTC ISO 값 자체는 맞다. line-guard 기준선 0(scripts/harness/baseline.json maxFilesOver200), 초과 5개: portal_auth_shell.ui.test.tsx 303줄, portal_summary.ui.test.tsx 248, support_access.ui.test.tsx 254, portalApi.ts 211, idem_b4.ui.test.tsx 272. portalApi 의 가져다 쓰는 곳은 src/app/[lang]/portal/** 7파일, PasswordChangeCard.tsx, portalApi.test.ts:17 — 모두 './portalApi' 또는 '@/lib/portal/client/portalApi' 로 가져온다."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs && npx next build"
attempt: 1
open:
  - none
---

# PGR42-HFIX — 하네스 build·line-guard·kst-guard 보정

## 할 일 1 — build: 설정 파일이 확장자 없는 import 를 하지 않게
- `src/lib/security/permissionsPolicy.ts` 를 `git mv` 로 `src/lib/security/permissionsPolicy.mjs` 로 바꾼다. 내용은 타입 표기 없이 같은 `export const PERMISSIONS_POLICY = '...';` 문자열 그대로(문자열 한 글자도 바꾸지 않는다).
- `next.config.ts:3` 을 `import { PERMISSIONS_POLICY } from './src/lib/security/permissionsPolicy.mjs';` 로 바꾼다.
- `src/lib/security/permissionsPolicy.test.ts:2` 를 `from './permissionsPolicy.mjs'` 로 바꾼다. 시험 본문은 그대로.
- 확인: `npx next build` 출력에 `Cannot find module` 이 없고 exit 0. swc 차단 경고 줄은 남아도 된다. REPORT 에 build 마지막 10줄을 붙인다.

## 할 일 2 — kst-guard: ReviewModal.tsx:73
`src/components/ehs/ReviewModal.tsx` 의 v2Mutate 호출 바로 앞(:70 위)에 `const reviewedAt = new Date().toISOString();` 한 줄을 두고, :73 본문을 `body: JSON.stringify({ reviewed_at: reviewedAt, conclusion: \`${summary}\n[SIGNED] ${signStatement}\` }),` 로 바꾼다. 값(UTC ISO, timestamptz 열)은 바뀌지 않는다. 확인: `node scripts/harness/kst-guard.mjs` 의 C 실측이 1 이하.

## 할 일 3 — line-guard: 200줄 초과 5개를 200줄 이하로
모든 파일은 분할 뒤 각각 200줄 이하여야 한다. it 블록은 **옮기기만** 하고 이름·본문·단언은 한 글자도 바꾸지 않는다. 새 시험 파일은 원래 파일의 import·vi.hoisted·vi.mock·도우미·beforeEach/afterEach 머리말을 그대로 복사해 쓴다(vi.mock 은 파일마다 있어야 하므로 공용 모듈로 빼지 않는다). 머리말에서 옮긴 블록이 쓰지 않는 import 만 지운다.
1. `src/lib/portal/client/portalApi.ts`: :190-211 의 fetchPortalShipments·fetchPortalDeliveryNote·fetchPortalInvoices·fetchPortalLedger 네 함수를 새 파일 `src/lib/portal/client/portalApiDocs.ts` 로 옮긴다(필요한 타입 import 와 `import { portalFetch } from './portalApi';`). portalApi.ts 끝에 `export { fetchPortalShipments, fetchPortalDeliveryNote, fetchPortalInvoices, fetchPortalLedger } from './portalApiDocs';` 한 줄을 둬서 가져다 쓰는 곳 9곳은 고치지 않는다. 함수 본문(경로 문자열 포함) 변경 금지.
2. `src/app/[lang]/portal/__tests__/portal_auth_shell.ui.test.tsx`(303줄): :161·:208·:227 블록을 새 파일 `portal_auth_shell_errors.ui.test.tsx` 로, :247 블록을 새 파일 `portal_auth_shell_login.ui.test.tsx` 로 옮긴다. describe 이름은 원래 이름 뒤에 ` — errors`, ` — login` 을 붙인다.
3. `src/app/[lang]/portal/__tests__/portal_summary.ui.test.tsx`(248줄): :201 블록을 새 파일 `portal_summary_legacy_shape.ui.test.tsx` 로 옮긴다.
4. `src/app/[lang]/settings/__tests__/support_access.ui.test.tsx`(254줄): :142·:157·:182·:228 블록을 새 파일 `support_access_guards.ui.test.tsx` 로 옮긴다. 새 파일이 200줄을 넘으면 :228 블록만 `support_access_membership.ui.test.tsx` 로 다시 나눈다.
5. `src/lib/v2/__tests__/idem_b4.ui.test.tsx`(272줄): :214 의 describe('의존성 보호: useApprovalWithdraw') 블록 전체(안의 it 2개 포함)를 새 파일 `idem_b4_deps.ui.test.tsx` 로 옮긴다.
- 확인: 분할 전후 `npx vitest run -c vitest.ui.config.mts` 의 전체 통과 시험 수가 같아야 한다(분할 전 수치를 먼저 적어 둔다). `node scripts/harness/line-guard.mjs` 가 PASS.

## 보고
`REPORT_PGR42-HFIX.md` 에 build 마지막 10줄, kst-guard 실측 줄, line-guard 출력 줄, UI 시험 분할 전·후 통과 수, 새 파일별 줄 수(`wc -l`), verify 각 명령 exit code.

## 금지
- `scripts/harness/baseline.json`·`kst-baseline.json`·하네스 스크립트 수정 금지(기준선 올리기로 통과 금지).
- it 블록·expect 삭제, 단언 완화, skip, 시험 이름 변경 금지 — 옮기기만.
- next.config.ts 에서 Permissions-Policy 헤더를 빼거나 문자열을 인라인으로 다른 값으로 바꾸는 것 금지(permissionsPolicy.mjs 에서 가져오는 구조 유지).
- ReviewModal 에서 reviewed_at 을 빼거나 KST 문자열로 바꾸는 것 금지(timestamptz 열, next.config.ts:3 과 무관).
- portalApi 가져다 쓰는 9곳의 import 경로 수정 금지(재수출로 해결).
- driverIsolation.test.ts·nextConfigRoot.test.ts·portalApi.test.ts 는 통과 확인용으로 owns 에 넣었다 — 이 세 파일 수정 금지(next.config.ts 를 읽거나 import 하는 시험이라 그대로 통과해야 한다).
- owns 밖 수정 금지. 커밋하지 않는다.
