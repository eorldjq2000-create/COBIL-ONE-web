# E2E-C1 조사 산출물 (research.md)

기준: 레인 `A:/lanes/lv1-e2e` HEAD 3e37f071 (local-v1-int 와 같음). 조사 2026-11-26 클로드.

## ① 고칠 곳 — 파일:줄 + 지금 글자
| 파일:줄 | 지금 글자(파일 안 등장 횟수) | 바꿀 것 |
|---|---|---|
| playwright.config.ts:8 | `testIgnore: ['**/known-defects/**'],` (1회) | `'**/crawl/**'` 추가 — 일반 e2e 실행이 크롤 스펙을 집지 않게 |
| package.json:20 | `"test:e2e": "playwright test",` (1회) | 바로 아래 `"test:crawl": "node tests/e2e/crawl/run-crawl.mjs",` |
| tests/e2e/crawl/* (새 폴더) | 없음 | 크롤 라이브러리·시험·프리로드·실행기·스펙 5파일 |
| playwright.crawl.config.ts (새 파일) | 없음 | 크롤 전용 설정(testDir tests/e2e/crawl, workers 1) |

근거(읽기만, 고치지 않음):
- `scripts/db/migrate.mjs:121` `if (process.env.COBIL_TEST_GRANT_ALL_MODULES === '1') {` — 시험 DB 전체 모듈 부여 트리거. 실제 설치본은 `ops/local-installer/launcher.mjs:24` `export async function applyMigrations({ databaseUrl, migrationsDir })` 로 db/migrations 만 적용(트리거 없음). 크롤은 launcher 의 applyMigrations 를 import 해 쓰므로 migrate.mjs 는 수정 0줄. 트리거 개수(`pg_trigger` tgname `test_grant_all_modules`)를 seed.json 에 기록.
- `ops/local-installer/launcher.mjs` 끝 `if (process.argv[1] && import.meta.url === pathToFileURL(...)` — import 해도 main 이 돌지 않음.
- `src/server/onboarding/service.ts:20` `await activateLicenseCode({ user_id: identity.id, code: trimmed, companyHint });` — 로컬 회원가입은 LICENSE_SERVER_URL `/api/v1/license/activate` 성공이 필수(`src/server/local/licenseClient.ts:184`). 응답 `{ ok:true, data }` 면 통과(`:177`).
- `src/server/onboarding/bootstrap.ts:19` `if (process.env.COBIL_LOCAL_MODE === 'true' && !url?.trim()) {` — SUPABASE_URL 이 없어야 로컬 계정 경로. 서버 env 에서 SUPABASE_* 제거 필요.
- `src/app/api/v2/local-auth/route.ts:83` signup → `{ session: { access_token } }`. `src/server/onboarding/schema.ts:8` companyOnboardingSchema(strict): company_name, display_name, agree_terms·agree_privacy·agree_dpa true, agree_marketing, license_code(4~64자).
- `src/server/db/pool.ts:17` `process.env.PG_APP_URL || process.env.DATABASE_URL`.
- 설치본 env 키(`pgr35-all/ops/local-installer/.env.local-template`, 값 미열람): COBIL_LOCAL_MODE, COBIL_LOCAL_BUILD, HOSTNAME, PORT, DATABASE_URL, LICENSE_SERVER_URL, LOCAL_SESSION_SECRET, VAT_ENCRYPTION_SECRET, CARRIER_ENCRYPTION_SECRET(+PG 관리 키). 빌드는 `build-windows-installer.ps1:40-41` COBIL_LOCAL_BUILD=true + NEXT_PUBLIC_COBIL_LOCAL_MODE=true → `next.config.ts:6` standalone.
- 로그인 화면 `src/app/[lang]/login/components/LoginForm.tsx` `#login-email`·`#login-password`·버튼 '로그인'(auth_swap.spec.ts:84-86 와 같은 선택자).
- 토스트 sonner 1.7 → `[data-sonner-toast][data-type="error"]`. 사이드바 `src/components/sidebar/SidebarMenuList.tsx:136` `<nav`.
- 메뉴 정의 `src/data/erpModules/*.ts` `href: "..."` 102개(시험 파일 제외). 화면 `src/app/[lang]/**/page.tsx` 139개.
- 모듈 매핑 `src/server/modules/routeModuleMap.ts:6` ROUTE_PREFIX_MODULES(API 접두사→모듈) — 스펙은 쓰지 않고 baseline.md 단계에서 클로드가 매핑.
- `package.json` 에 `"type"` 없음(CJS) — 스펙(.ts)이 `.mjs` 를 import 하면 require(esm)(메인 node v26.3.0, 노트북 v26.13) — crawlLib.mjs 에 최상위 await 금지.
- tsconfig include 는 src 와 `**/*.mts` 만(시험 .ts·.mjs 는 typecheck 게이트 밖). line-guard 는 src 만(scripts/harness/line-guard.mjs:9). eslint 는 `eslint .` 전체(경고 래칫 220).

## ② 영향 범위 — 명령과 결과
- 명령: `git grep -ln "testIgnore\|test:crawl\|tests/e2e/crawl" -- . ":!node_modules"`
- 결과: playwright.config.ts (testIgnore). 그 밖 0건 — 새 이름은 다른 곳에서 쓰지 않음.
- owns: playwright.config.ts, package.json, playwright.crawl.config.ts, tests/e2e/crawl/ 5파일, PLAN.md, REPORT_E2E-C1.md. 금지에 이름: scripts/db/migrate.mjs, ops/local-installer/*, src/**.

## ③ HEAD verify (3e37f071, 메인 PC)
- `npx eslint playwright.config.ts --max-warnings 0` → exit 0.
- `npx playwright test --list`(기본 설정) → exit 1, 기존 결함: `tests/e2e/spike_auth.spec.ts:6` `.env.spike.local not found`, `tests/e2e/w4/t-server.spec.ts:4` describe 안 test.use. 이 계약에 묶지 않는다(크롤은 별도 설정 파일로 돈다). verify 에 기본 설정 --list 를 넣지 않는다.
- 나머지 verify 명령은 새 파일 대상이라 HEAD 에서 해당 없음.
- RED: 할 일 1번 시험은 새 모듈(crawlLib.mjs·egressLog.mjs)을 시험하므로 HEAD 에서는 import 오류로만 실패한다 → RED 해당 없음(precheck 에 사유).
