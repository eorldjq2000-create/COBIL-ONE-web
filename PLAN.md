---
intent: "W4 확장 흐름 U-S — 고객/거래처 포털 — 별도 principal 인증"
risk: high
bundle: "포털은 직원 소속과 다른 principal·거래처·문서 공개 권한으로 움직이므로 인증과 주문·출하·청구·원장 열 제한을 한 경계로 묶어야 한다."
owns:
  - "src/server/portal/w4/types.ts"
  - "src/server/portal/w4/schemas.ts"
  - "src/server/portal/w4/auth.ts"
  - "src/server/portal/w4/definePortalRoute.ts"
  - "src/server/portal/w4/principals.ts"
  - "src/server/portal/w4/invites.ts"
  - "src/server/portal/w4/sessions.ts"
  - "src/server/portal/w4/queries.ts"
  - "src/server/portal/w4/orders.ts"
  - "src/server/portal/w4/shipments.ts"
  - "src/server/portal/w4/invoices.ts"
  - "src/server/portal/w4/ledger.ts"
  - "src/server/portal/w4/documents.ts"
  - "src/app/api/v2/portal/me/route.ts"
  - "src/app/api/v2/portal/invites/route.ts"
  - "src/app/api/v2/portal/invites/accept/route.ts"
  - "src/app/api/v2/portal/invites/[id]/revoke/route.ts"
  - "src/app/api/v2/portal/orders/route.ts"
  - "src/app/api/v2/portal/orders/[id]/route.ts"
  - "src/app/api/v2/portal/shipments/route.ts"
  - "src/app/api/v2/portal/shipments/[id]/route.ts"
  - "src/app/api/v2/portal/invoices/route.ts"
  - "src/app/api/v2/portal/invoices/[id]/route.ts"
  - "src/app/api/v2/portal/ledger/route.ts"
  - "src/app/api/v2/portal/documents/[id]/download/route.ts"
  - "tests/pg/w4_u_auth.test.ts"
  - "tests/pg/w4_u_invites.test.ts"
  - "tests/pg/w4_u_scope.test.ts"
  - "tests/pg/w4_u_documents.test.ts"
  - "tests/pg/w4_u_http.test.ts"
  - "tests/e2e/w4/u-server.spec.ts"
  - "REPORT_W4_U-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/portal src/app/api/v2/portal src/server/resources/domains/subscription_ai_portal_portal.ts 결과는 기존 공용 정의 한 파일뿐이다. Get-Content src/server/resources/domains/subscription_ai_portal_portal.ts -Encoding UTF8 로 portal_principal·portal_invite·portal_document_access와 privacy/support 혼재를 확인했다. 그 기존 파일은 owns에서 제외한다. portal/w4·portal API·시험·보고서는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd playwright test tests/e2e/w4/u-server.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 2
prior_failure:
  - "1차가 src/app/api/v2/portal/invites/accept/route.ts 에서 오류 원문(error.message)을 응답에 붙여 error-leak 게이트 94→95 로 초과."
open:
  - "공용 portal 정의 분리는 X 단독 수정 후 C registry 등록이다. U가 혼재 파일을 복사하거나 새 정의를 이중 등록하지 않는다."
  - "별도 principal 요청 컨텍스트/RLS·초대 유일성/폐기·Auth 메일 action은 C 인계가 필요하다. 직원 member_id를 가짜로 채워 통과하지 않는다."
  - "S 주문·L 출하·F 송장/원장·C 파일 경계의 허용 DTO가 필요하다. 포털 UI/R·기존 19개 route·30개 Firebase 해소는 후속이다."
---

## 실행 범위와 고정 규칙
이 파일은 구현 계약 초안이다. 지금은 읽기·초안 작성만 하며 아래 시험/빌드/DB/네트워크/구현을 실행하지 않는다.
후속 구현 기준은 A:/lanes/pgr2int의 위 HEAD이며 별도 승인된 레인에서 정확한 owns만 수정한다.
포그라운드로만 실행한다. 하위 에이전트 금지. 커밋·push 금지. 배포·미리보기 배포 금지.
UTF-8 BOM 없이 작성한다. 파일당 200줄 이하. 단언 삭제·압축·완화 금지. 기준선 완화 금지.
설계 문서 읽지 마라. 필요한 사실과 인계 조건은 이 계약 본문에 직접 적었다.
A:/lanes/_K_RULES.md·저장소 AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 화면용 서버 수정 금지에 대해서만 이 S 초안이 승인되면 명시된 업무 서버 owns가 예외다. 공용 서버/API·v2 클라이언트는 읽기 전용이다.
owns 밖 추가·수정·삭제 금지. 추가 분리가 필요하면 계약부터 다시 고정한다. 기존 slotManifest.generated.ts와 다른 레인 변경을 보존한다.
시작·종료 git status --short와 git diff --name-only를 기록한다. 새 의존성·Firebase 새 쓰기·옛 API 폴백·가짜 UUID/기본 수량 금지.
표준 Postgres를 원장으로 쓴다. Supabase 전용 기능은 꼭 필요한 경우만 사용하고 REPORT에 전용 기능/이유를 적는다.
공유 파일은 C에 변경 제안/실패 입력/파일:줄을 제출하고 C가 직렬 통합한다. X 소유 정의 분리는 X 처리 후 C 등록이며 업무가 직접 수정하지 않는다.
C 전담은 registry/index/aggregator·공통 fields/zod·마이그레이션 번호/SQL·locale·인증/셸·시험 설정/게이트·src/server/outbound/storage다.
최대 동시 4슬롯에는 C/X 통합도 포함한다. 네 업무 실행 중 공유 변경은 한 업무를 대기시켜 합류하며 무거운 PG/빌드는 전체 동시 2개 이하다.
실제 자원 create/updateSchema·listColumns·readOnly를 읽고 허용 필드만 쓴다. 없는 필드/입력을 버리지 말고 기능 준비 중과 자원 보강 표로 남긴다.
권한/조회 실패는 fail-closed, 정상 AAL1은 보존한다. 민감 작업 AAL2·회사/지점/RLS·멱등 키·트랜잭션·감사·KST를 함께 검증한다.
비밀값은 서버 환경변수만, 클라이언트는 승인된 NEXT_PUBLIC 허용 목록만. 외부 호출은 src/server/outbound만 사용한다.
송신 허용 호스트·개인정보 최소화/가림·메타 감사를 적용한다. 로그/오류/REPORT에 개인정보·암호문·해시·토큰 값을 남기지 않는다.
응답은 허용 열만, 오류 보고는 sendDefaultPii=false와 본문/쿠키/Authorization 제거다. 공용 보강 필요는 C 합류 전 차단이다.
후속 구현자는 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md·C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md·C:/Users/cs376/.agents/skills/supabase/SKILL.md 원문을 읽는다.


## 할 일 1번 — 실패하는 시험 먼저
1. w4_u_scope.test.ts는 회사1 거래처A principal로 거래처B·회사2의 주문/출하/송장/원장/파일 ID를 바꾸어 요청하고 노출/쓰기 0을 먼저 실패로 확인한다.
2. w4_u_auth.test.ts는 정상 portal principal 성공과 직원 membership만 있는 계정·정지/폐기 principal·만료 JWT·서명 오류·다른 Auth sub 거부를 실제 HTTP/RLS로 검증한다.
3. w4_u_invites.test.ts는 만료/철회/재사용·동시 수락·다른 수신자·잘못된 토큰으로 principal 중복/권한 부여 0을 단언한다.
4. 문서 미공개·공개기한 만료·다른 principal·타 회사 file_id·원가/은행/연락처 열 삽입 응답이 허용 DTO 밖으로 나오지 않음을 단언한다.

## 할 일 2번 — 별도 principal 인증
1. Supabase Auth의 서명/issuer/audience/exp/sub 검증은 C의 공용 검증기를 재사용한다. 로그인/복구는 Auth SDK 흐름이며 비밀번호를 별도 DB에 저장하지 않는다.
2. JWT가 유효해도 직원 membership을 포털 권한으로 쓰지 않는다. auth_user_id에 결속된 활성 portal_principal과 서버의 company_id/party_id를 매 요청 확인한다.
3. company_code·party_id·principal_id·문서 ID·x-company-id를 클라이언트가 보내도 권한 출처가 되지 않는다. 선택 컨텍스트는 검증된 principal 후보와 다시 대조한다.
4. 같은 Auth sub가 직원/여러 portal principal을 겸해도 권한을 합치지 않는다. 회사/거래처 전환마다 별도 컨텍스트와 캐시를 사용한다.
5. definePortalRoute는 직원 전용 R wrapper를 억지로 통과하지 않는다. 공용 JWT·트랜잭션·오류·멱등 도구를 재사용하고 C가 등록한 principal 요청 컨텍스트/RLS를 사용한다.
6. DB 보강은 C에 함수 인자·최소 GRANT·search_path·RLS·공개 프로시저 직접 호출 거부 시험을 제출한다. 서비스 역할 조회·가짜 member UUID 금지.
7. 초대 생성/철회는 내부 권한자 AAL2 경계, 수락은 로그인 수신자와 단일 사용 초대 증명을 결합한다. 일반 포털 조회에는 불필요한 직원 MFA를 강제하지 않는다.
8. 초대 식별자는 충분한 난수·짧은 만료·서버 검증·재사용 차단으로 처리한다. 토큰/해시/이메일은 로그·응답 DTO·분석 URL에 남기지 않는다.
9. 전달 링크는 토큰이 접근 로그/Referer/외부 분석에 남지 않는 C 승인 교환 경계를 사용한다. 초대 수락·principal 결속·상태·감사는 한 트랜잭션이다.
10. 로그아웃·복구·초대 폐기·principal 정지 후 권한이 즉시 사라지는지 확인한다. Auth/DB 조회 예외는 빈 데이터나 직원 폴백 성공으로 바꾸지 않는다.

## 할 일 3번 — 포털 전용 조회와 문서
1. orders/shipments/invoices/ledger는 S/L/F의 검증된 원장만 조회한다. 포털용 허용 열을 별도 고정하고 내부 R 전체 행을 그대로 중계하지 않는다.
2. 목록·상세·총수·집계·검색·페이지 넘김 모두 company+party+principal 공개 조건을 SQL/RLS 양쪽에 적용한다. 없는 행과 접근 불가 행의 정보 차이도 최소화한다.
3. 납품서/첨부는 portal_document_access의 principal·문서 종류/ID·공개시각/만료와 실제 원본 문서/파일 소유 회사를 함께 검사한다.
4. 다운로드는 C의 인증 파일 경계를 소비한다. 직원 files/download로 우회하거나 외부 URL을 그대로 반환하지 않는다. 스트림/미리보기에도 같은 조건이다.
5. 새 주문 입력이 필요한 화면은 S의 확정된 입력 DTO/전이를 인계받기 전 읽기 전용이다. 조회 경로에서 몰래 확정·수금·전표를 쓰지 않는다.
6. 표시명은 실제 parties/items 허용 열에서 읽는다. company_code를 UUID로 추측 변환하거나 없는 금액/수량·주소·연락처를 기본값으로 만들지 않는다.
7. 초대 메일 등 외부 호출은 src/server/outbound 한 경계만 사용하며 목적상 필요한 주소만 최소화한다. 원문 수신자·토큰을 송신 감사에 기록하지 않는다.
8. REPORT에 principal 상태/인증/입력/허용 열/거부 코드·RLS·공유 함수 요청과 U-U 실제 로그인/재설정/상세/로그아웃 시나리오를 인계한다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_u_scope.test.ts
실제 행동 단언의 RED→수정→GREEN을 기록한다. 구문/import 오류·SDK 메서드 존재 분기·약한 부정 단언·대기시간 증가를 RED/PASS로 대체하지 않는다.
verify는 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 등록/환경 미비·필수 시험 미수집·SKIP·미실행은 부분/차단이다.
npm.cmd audit --omit=dev --json을 시작/종료에 별도로 실행해 원문 exit code와 수량 비교 판정을 분리한다.
moderate 13·high 0·critical 0보다 증가 금지, 시작값이 낮으면 그 값을 유지한다. 조회/JSON 실패는 검증 실패이며 예외/기준선 추가 금지다.
rg -n으로 변경 함수/필드/경로·import/export·props/반환형 소비자를 src/apps/packages/scripts/tests 전수 확인한다. 없는 디렉터리는 미확인으로 기록한다.
partners-recruiting 등 외부 저장소의 경로/공유 DB 소비자는 미확인이다. 미발견을 소비자 0으로 보고하거나 옛 파일 삭제 근거로 쓰지 않는다.
같은 키/같은 본문 재요청·동시 요청 효과 1회, 같은 키/다른 본문 409·row_version 충돌·401/MFA·500/timeout·부분 실패 복구를 실제 HTTP+PG로 확인한다.
정상 성공과 거부를 실제 인증/RLS 경유 HTTP 및 PG 행/원장/감사로 대조한다. provider/storage mock은 보조 증거이며 실효과 확인을 대신하지 않는다.
실제 인증 E2E의 trace/screenshot/video는 끈다. 인증 헤더 값·TOTP QR·개인정보·비밀값은 관측 산출물에서 제외한다.
REPORT에 변경 파일·호출부/DTO 표·실패 보존·공유 파일/번역/SQL 제출·명령/exit code·Test Files/Tests/skip·미확인을 그대로 적는다.
전체 Firebase 래칫 시작/종료와 이 owns의 전환 집합·다른 레인 기여를 분리한다. AD는 161개 별도 분모이며 고객 기본 래칫 기여 0이다.
정의/인덱스/RLS/송신/상태 보강이 합류하지 않으면 S 완료 금지다. API·오류·허용 열·resource_type과 후속 U 수용 시나리오를 인계한다.
기능을 숨긴 상태로 완료 건수를 올리지 않는다. 이번 S/U를 해당 묶음 R·Firebase 전체 제거·출시 완료로 확대하지 않는다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3 순차 완료와 각 두 검증기 통과 전 최종 승인하지 않는다.

## 2차 (attempt 2) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 구현은 커밋돼 있다.
1. src/app/api/v2/portal/invites/accept/route.ts 의 catch 를 서버 공통 함수 `httpErrorResponse`(src/server/http/errors.ts) 로 바꾼다 — HttpError 큐레이션 문구만, 그 외 고정 500. 변수 이름 바꾸기·문자열 쪼개기로 게이트를 피하지 마라. `node scripts/harness/error-leak-guard.mjs` 가 94 이하.
2. 시험: 초대 수락 실패(만료·이미 사용·다른 회사 토큰)에서 응답에 내부 id·오류 원문이 없음.
3. Postgres 기동 확인 후 tsc·src/server·PG 전체를 포그라운드로 돌려 원문 줄을 REPORT 에.
