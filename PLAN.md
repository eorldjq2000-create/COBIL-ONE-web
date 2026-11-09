---
intent: "PGR24-WL4 — W4 묶음 단위로 기능 모듈을 켜고 끄는 플래그 체계(회사별)를 만들어, 구매자가 원하는 기능만 납품·노출할 수 있게 한다(꺼진 모듈은 메뉴에서 숨고 서버 라우트도 403)."
risk: medium
bundle: "화이트라벨 WL4 — WL0 조사 보고서의 다음 계약 후보."
owns:
  - "tests/pg/wl4_modules_routes.test.ts"
  - "src/app/api/v2/sales-orders/route.ts"
  - "src/app/api/v2/journal-entries/route.ts"
  - "src/contexts/FeatureFlagContext.tsx"
  - "src/server/auth/readFeatureFlags.ts"
  - "src/server/modules/**"
  - "src/app/api/v2/me/flags/route.ts"
  - "src/components/sidebar/SidebarMenuList.tsx"
  - "src/components/sidebar/__tests__/**"
  - "src/server/http/defineRoute.ts"
  - "src/server/http/__tests__/**"
  - "tests/pg/wl4_*.test.ts"
  - "db/migrations/0037_feature_modules.sql"
  - "REPORT_PGR24-WL4.md"
owns_source: "클로드 확인(11-09 21:45) — A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md 0.2절 후보 WL4 의 owns 추정을 기준으로, 다른 레인과 겹치는 파일(SidebarMenuHeader.tsx — pgr23-shell)은 제외."
verify: "npx tsc --noEmit && npx vitest run"
attempt: 2
prior_failure:
  - "1차: readModules.ts:24-36 catch 가 모든 DB 오류를 삼켜 전부 켜짐으로(fail-open), defineRoute.ts:53-56 대행 경로가 모듈 검사(:60) 전에 return, 실제 라우트 연결 0, defineRoute 무관 재포맷 +77/-60."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라 — 단 같은 폴더 밖 `A:/lanes/pgr24-wl0/REPORT_PGR24-WL0.md` 의 해당 분류 표는 읽는다(현재 값·파일:줄 목록).
**기능을 지우거나 503 으로 바꾸거나 시험 경로를 피하게 해서 통과시키는 것 금지(사장님 지시). 화면에 보이는 결과는 지금과 똑같아야 한다(기본 브랜드 = 코빌원) — 바뀌는 건 값이 어디서 오는지뿐이다.**

## 할 일
1. 먼저 현황 조사(기존 me/flags·FeatureFlagContext·readFeatureFlags 구조)를 REPORT 에 짧게.
2. **실패하는 시험 먼저**: (a) PG — 회사별 모듈 켜짐 표(0037 마이그레이션, RLS·FORCE, cobil_app 은 자기 회사 행 읽기만, 쓰기는 운영자 함수로만) (b) 꺼진 모듈의 v2 라우트 호출 → 403 `MODULE_DISABLED` + DB 쓰기 0 (c) 켜진 모듈은 지금과 똑같이 동작 (d) 사이드바에서 꺼진 모듈 메뉴가 숨는다.
3. 모듈 목록은 W4 묶음(A:/lanes/_w4plan/W4_BUNDLES.md 2절 묶음 열)을 기준으로 `src/server/modules/catalog.ts` 에 정의. **기본값은 전부 켜짐** — 기존 회사·기존 시험은 아무것도 바뀌지 않아야 한다.
4. 라우트 연결: defineRoute 에 `module` 선택 옵션을 추가하고(없으면 검사 안 함 = 현재 동작 유지), 이번 계약에서는 옵션 추가와 시험용 라우트 1~2개 연결까지만. 전 라우트 일괄 적용은 다음 계약.
5. 검증: tsc, 단위 전체, UI, PG 전체(Postgres 127.0.0.1:5432 확인 후). 요약 줄 원문을 REPORT 에. 0034·0035·0036 번호는 다른 레인 것 — 0037 만 쓴다.

## 보정 (attempt 2) — 이 절만 하면 된다
1. **fail-open 제거**: `src/server/modules/readModules.ts:30-35` — 오류 코드가 42P01(표 없음, 마이그레이션 전)일 때만 기본값(전부 켜짐)을 쓰고, 그 밖의 오류는 `throw err`. 시험: readModules 가 42P01 이 아닌 오류(예: 연결 오류 흉내)에서 예외를 던지는지, defineRoute 를 거친 요청이 그때 503(모듈 확인 불가)이고 DB 쓰기 0 인지.
2. **대행 우회 차단**: `src/server/http/defineRoute.ts` 의 대행(impersonation) 분기(:53-56) 가 return 하기 전에도 `definition.module` 이 있으면 `assertModuleEnabled` 를 같은 회사 기준으로 실행. 시험: 꺼진 모듈 라우트를 대행 세션으로 호출 → 403 MODULE_DISABLED + DB 쓰기 0.
3. **순서**: 모듈 검사를 멤버십 확인(:61-70 authorize) 뒤로 옮긴다(비회원이 모듈 상태를 알 수 없게). 시험: 다른 회사 id + 꺼진 모듈 → 멤버십 오류(403/404)가 먼저, MODULE_DISABLED 가 아님.
4. **실제 연결**: 실제 v2 라우트 2개에 `module:` 을 건다 — `src/app/api/v2/journal-entries/route.ts`(F 재무) 와 `src/app/api/v2/sales-orders/route.ts`(S 영업)(두 파일을 owns 에 추가함). 각 라우트의 기존 PG 시험이 그대로 통과해야 하고, 꺼졌을 때 403 시험을 tests/pg/wl4_modules_routes.test.ts 에 추가.
5. **재포맷 되돌림**: defineRoute.ts 에서 이번 기능과 무관한 줄 바꿈(try/catch 합치기·주석 삭제 등)을 1차 이전 모양으로 되돌려, diff 가 module 관련 줄만 남게 한다.
6. 시험 순서 의존 제거: tests/pg/wl4_modules.test.ts (a)가 (e)(:133)의 상태에 기대지 않게 각 시험이 자기 상태를 설정·원복.
7. 검증: tsc, 단위 전체, UI, PG 전체(Postgres 확인 후). 요약 줄 원문을 REPORT 에. **금지: 오류 시 켜짐으로 돌아가는 다른 우회, 시험에서 대행 경로를 빼기.**
