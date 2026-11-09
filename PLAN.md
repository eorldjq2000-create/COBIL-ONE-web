---
intent: "PGR23-SHELL — 관리자 앱 기동 불가(동적 경로 슬러그 충돌)와 모든 화면 공통 셸 오류(로고 링크 /en/KO 404, seat-status·companies/branches 401)를 고친다."
risk: medium
bundle: "관리자 앱 슬러그 충돌·셸 언어 링크·셸 401 은 모두 '모든 화면이 깨짐으로 보이는' 공통 원인이라 한 계약으로 묶는다."
owns:
  - "src/server/auth/**"
  - "src/app/api/company/**"
  - "src/app/api/companies/**"
  - "src/lib/authWiring.companies.test.ts"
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
attempt: 4
prior_failure:
  - "3차 적대 검수: v2 경로 resolveAuth.ts:34-50 이 aal 을 보지 않아 비밀번호만 아는 대표(aal1)가 지점 생성·삭제(branches/route.ts:31-75)·초대코드 재발급(codes/route.ts:30-53) 가능. 이전엔 401 로 막혀 있던 경로."
  - "2차: 401 을 없애려고 헤더 company_code 를 믿고 master 역할을 기본 부여 — 테넌트 위조 구멍. authWiring.companies 시험 회귀."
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

## 보안 보정 (attempt 3) — 이 절만 하면 된다. 2차는 반려됐다
반려 사유(클로드 검수): `src/app/api/company/seat-status/resolveAuth.ts:34-46` 이 요청 헤더 `x-company-code` 를 회사 코드로 믿고 역할 기본값을 'master' 로 준다. 58·87줄 병합 순서 때문에 헤더 값이 DB 값을 덮는다. **로그인만 하면 아무 회사의 최고 권한이 된다.** 또 `src/lib/authWiring.companies.test.ts` 가 깨졌다(companies 라우트가 verifyUser 를 import 하지 않음).
1. **실패하는 시험 먼저**(tests/shell): Bearer 로그인 사용자 A(회사 X 소속)가 `x-company-code` 또는 `x-company-id` 에 회사 Y 를 넣고 seat-status·companies/branches 를 부르면 403 이고 DB 쓰기 0. 소속 없는 사용자는 403. 역할은 DB 의 실제 역할만, 기본 'master' 부여 없음.
2. resolveAuth 를 고친다: 회사·역할은 `src/server/auth/resolveIdentity.ts` 의 소속 조회(또는 defineRoute 가 쓰는 x-company-id 소속 검증과 같은 함수)로만 정한다. 헤더는 "어느 소속 회사인지 고르는 값"으로만 쓰고 소속 목록에 없으면 403. Firestore 문서·PG 조회 실패를 삼키고 통과시키지 말고 401/503 으로 닫는다.
3. `authWiring.companies.test.ts` 가 요구하는 대로 5개 companies 라우트가 verifyUser 경로를 유지하게 하거나, 그 시험의 의도(모든 companies 라우트가 공용 인증을 거침)를 지키는 방식으로 고친다 — 시험 단언을 지우지 마라.
4. 검증: tsc, `npx tsc --noEmit -p apps/admin`(.next/types 캐시 오류는 `apps/admin/.next` 를 지우지 말고 무시 사유만 적어라), 단위 전체, UI, 관리자 앱 `npx vitest run -c apps/admin/vitest.config.mts apps/admin`, `npx vitest run -c tests/shell/vitest.config.mts`. 요약 줄 원문을 REPORT 에. 커밋하지 마라.

## 보정 (attempt 4) — 이 절만 하면 된다. 원인은 클로드가 확정했다
1. `src/app/api/company/seat-status/resolveAuth.ts` 의 v2(Bearer) 경로에서, **try 블록 밖**(:52-54 catch 가 메시지를 '소속 없음'으로 바꾸므로 try 안 금지)에 다음을 넣는다: `req.method !== 'GET' && profileNeedsMfa(profile) && authUser.payload?.aal !== 'aal2'` 이면 `{ error: 'MFA_REQUIRED', status: 403 }` 반환. `profileNeedsMfa` 는 레거시와 같은 기준(src/lib/mfaPolicy.ts:46,82-86 — 대표 MFA 필수)을 재사용하는 함수로, 같은 파일이나 src/server/auth 아래에 둔다. GET 은 막지 않는다(셸 401 재발 방지).
2. 403 MFA_REQUIRED 를 고른 이유: `src/lib/apiClient.ts:37-45` 가 그때만 단계 인증을 띄운다. 코드 이름을 바꾸지 마라.
3. 시험(tests/shell/tenantAuth.test.ts): :134-142 정상 대표 200 사례를 aal2 토큰으로 바꾸고, 같은 대표 aal1 로 POST·PATCH·DELETE(지점)와 codes POST → 403 MFA_REQUIRED + DB 쓰기 0 + verifyUser 미호출. aal1 GET → 200(막히지 않음). 위조 헤더 사례 중 1건은 master=true 사용자(shellDbMocks.ts:25 변형)로 추가해 역할 검사가 아닌 소속 검사로 403 이 나는지 판별.
4. 검증: tsc, 단위 전체, UI, `npx vitest run -c tests/shell/vitest.config.mts`, `npx vitest run src/lib/authWiring.companies.test.ts`. 요약 줄 원문을 REPORT 에. **금지: GET 까지 막기, catch 안에 넣어 메시지 바꾸기, 시험에서 aal1 사례 빼기.**
