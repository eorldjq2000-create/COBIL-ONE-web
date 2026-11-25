# SEED-1 조사 (2026-11-26, 클로드)

## 결정 근거
- 사장님 결정 원본 `코빌원_로컬판_안티감사_검증_20261126.md` 106줄: 라이선스 하나로 18개 모듈을 모두 연다. 첫 회사 생성 때 18개 ON 행(access_mode='ON')을 시드한다. 게이트 코드와 SaaS 결제 경로는 그대로 둔다. 22·118줄: 우회 코드 대신 시드로 한다. 결정사항표 §5 R1(=O7)에 적혀 있다.
- 기준선 크롤(E2E-C1 baseline.md, 1c599eb1) 결과: 로컬 회사의 company_feature_module 행이 0개이고, 13개 모듈이 403이다.

## ① 고칠 곳(지금 글자)
- `ops/local-installer/pgRuntime.mjs:6` `const sleep = (ms) => new Promise((r) => setTimeout(r, ms));` 바로 아래에 시드 SQL 상수를 넣는다.
- `ops/local-installer/pgRuntime.mjs:145` `  if (appUser && appPass) {` 바로 위에서 시드를 실행한다(applyMigrationsWithPsql, 실제 설치본의 portable psql 경로).
- `ops/local-installer/launcher.mjs:14` `  ensurePortablePostgres,` 아래에 import 를 더한다.
- `ops/local-installer/launcher.mjs:53` `  } finally {` 바로 위에서 시드를 실행한다(applyMigrations, DATABASE_URL 경로. 크롤도 이 경로를 쓴다).
- `tests/e2e/crawl/run-crawl.mjs:48` seed 객체, `:112` 모듈 행 기록 아래에 me/flags 기록을 더한다.

## 왜 마이그레이션(db/migrations)이 아니라 설치기 전용 SQL 인가
- `db/migrations/0037_feature_modules.sql:18`: cobil_app 은 company_feature_module 에 insert 할 수 없다. 쓰기는 security definer 함수로만 한다.
- db/migrations 는 SaaS(`scripts/db/migrate.mjs`)도 돈다. 여기에 무조건 시드를 넣으면 SaaS 회사가 결제 없이 18개 모듈을 받는다.
- 설치기 두 경로(`launcher.mjs:24` applyMigrations, `pgRuntime.mjs:126` applyMigrationsWithPsql)는 로컬 설치본 전용이다(public.local_schema_migrations 사용). 여기서 postgres 슈퍼유저로 트리거 함수를 만들면 RLS·권한 문제가 없다(migrate.mjs:121 시험용 트리거와 같은 방식).
- 매 기동마다 실행해도 안전하다: create or replace, drop/create trigger, on conflict do nothing. 업그레이드 설치본(회사가 이미 있고 행이 0개)도 기존 회사 채우기 insert 로 행이 생긴다.
- 결제 효과(`src/server/billing/payments/effects.ts`·`0060_module_purchase.sql`)와 게이트(`src/server/modules/readModules.ts`)는 고치지 않는다.
- S3 몫 파일(local-auth route·useRegisterMasterForm·me/license·licenseWriteGuard·defineRoute)과 S1 몫(src/locales)과 겹치지 않는다.

## ② 영향 grep
`grep -rl --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude-dir=_prod_batches -e pgRuntime.mjs -e launcher.mjs ops tests scripts src`
→ build-windows-installer.ps1, cobil-one.iss, CobilOneLauncher.cs, launcher.mjs, obfuscate-stage.mjs, __tests__/installerPackaging.test.mjs, __tests__/localInstaller.test.mjs, tests/e2e/crawl/run-crawl.mjs. 새 파일을 만들지 않으므로(상수로 넣음) 설치 묶음(ps1·iss) 목록은 바꾸지 않는다.

## ③ HEAD verify
`node --test ops/local-installer/__tests__/localInstaller.test.mjs ops/local-installer/__tests__/installerPackaging.test.mjs tests/e2e/crawl/crawl-lib.test.mjs` → 21/21 pass, exit 0. eslint 4파일 exit 0 (2026-11-26 07:40).

## 실측 증명(머지 뒤)
노트북 재크롤의 seed.json 으로 확인한다: localSeedTrigger 1, modules 18행 전부 enabled true·access_mode ON, flagsStatus 200·flagModules 18개 전부 true.
