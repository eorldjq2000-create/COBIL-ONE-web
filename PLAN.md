---
intent: "PGR24-WL4 — W4 묶음 단위로 기능 모듈을 켜고 끄는 플래그 체계(회사별)를 만들어, 구매자가 원하는 기능만 납품·노출할 수 있게 한다(꺼진 모듈은 메뉴에서 숨고 서버 라우트도 403)."
risk: medium
bundle: "화이트라벨 WL4 — WL0 조사 보고서의 다음 계약 후보."
owns:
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
attempt: 1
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
