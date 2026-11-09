---
intent: "PGR23-SHELL — 관리자 앱 기동 불가(동적 경로 슬러그 충돌)와 모든 화면 공통 셸 오류(로고 링크 /en/KO 404, seat-status·companies/branches 401)를 고친다."
risk: medium
bundle: "관리자 앱 슬러그 충돌·셸 언어 링크·셸 401 은 모두 '모든 화면이 깨짐으로 보이는' 공통 원인이라 한 계약으로 묶는다."
owns:
  - "apps/admin/src/app/api/admin/integrations/[provider]/**"
  - "apps/admin/src/app/api/admin/integrations/[section]/**"
  - "apps/admin/src/app/api/admin/integrations/*.test.ts"
  - "apps/admin/src/**/integrations*.test.ts"
  - src/components/sidebar/**
  - src/contexts/LanguageContext.tsx
  - src/app/api/company/seat-status/**
  - src/app/api/companies/branches/**
  - src/components/layout/**
  - src/hooks/**
  - tests/shell/**
  - REPORT_PGR23-SHELL.md
owns_source: "클로드 확인(11-09 19:40) — apps/admin/src/app/api/admin/integrations 아래 [provider]/test/route.ts 와 [section]/route.ts 가 같은 위치의 다른 슬러그라 Next 가 기동을 거부(화면 점검 6차 원문). SidebarMenuHeader.tsx:22 가 LanguageContext 의 표시 코드 KO 로 /${lang}/dashboard 를 만든다. 점검 6차에서 seat-status 401 129화면, companies/branches 401 118화면."
verify: "npx tsc --noEmit && npx tsc --noEmit -p apps/admin && npx vitest run"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 비밀값 출력 금지. 설계 문서는 읽지 마라.
**기능을 지우거나 항상 503 으로 바꾸거나 시험이 그 경로를 안 타게 해서 통과시키는 것은 금지다(사장님 지시). 고칠 수 없으면 파일:줄과 이유를 REPORT 에 적고 멈춰라.**

## 할 일
1. **실패하는 시험 먼저**: tests/shell/ 에 (a) 관리자 앱 동적 경로 슬러그 충돌 검사(apps/admin/src/app 아래 같은 위치에 서로 다른 [슬러그] 폴더가 있으면 실패) (b) 사이드바 로고 링크가 주소 언어(ko·en 소문자 경로 세그먼트)를 쓰는지 (c) seat-status·companies/branches 가 v2 세션(Bearer)으로 호출될 때 401 이 아닌지 — 실제 핸들러를 불러 검사.
2. `[section]` 과 `[provider]` 를 하나의 슬러그로 통일한다. 바깥 주소는 그대로(/api/admin/integrations/<값>, /<값>/test), 핸들러의 params 이름만 바뀐다. 그 경로를 import 하는 시험을 같이 고친다. 그다음 `npx next build` 를 apps/admin 에서 돌려 기동 가능 여부를 REPORT 에 원문으로(의존성이 없으면 미실행 사유).
3. 로고 링크·같은 패턴: `/${lang}/` 를 만드는 곳 중 lang 을 useLanguage 표시 코드에서 받는 곳을 grep 으로 전부 찾아 주소 언어로 바꾼다(목록을 REPORT 에).
4. seat-status·companies/branches 401: 원인을 찾는다(옛 Firebase 토큰을 기대하는지 등). 고치는 방법은 v2 세션 인증으로 바꾸는 것이다 — 라우트를 지우거나 화면에서 호출을 빼서 오류를 숨기지 마라.
5. 검증: verify 와 UI `npx vitest run -c vitest.ui.config.mts`, 관리자 앱 `npx vitest run -c apps/admin/vitest.config.mts apps/admin`. 요약 줄 원문을 REPORT 최종 검증 절에.
