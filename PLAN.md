---
intent: "W4 잔여·운영 D-S — 대시보드·BI·AI — AI 호출은 서버 공용 송신 함수 src/server/outbound 만"
risk: high
bundle: "KPI·BI 권한과 AI 조회 범위·동의·사용량은 같은 회사/지점 원장과 데이터 최소화 정책을 공유하므로 서버 집계와 실행 경계를 함께 검증한다."
owns:
  - "src/app/api/v2/analytics/abc/route.ts"
  - "src/app/api/v2/analytics/dashboard/route.ts"
  - "src/app/api/v2/analytics/overview/route.ts"
  - "src/app/api/v2/analytics/products/route.ts"
  - "src/server/analytics/abc.test.ts"
  - "src/server/analytics/abc.ts"
  - "src/server/analytics/authz.ts"
  - "src/server/analytics/dashboard.ts"
  - "src/server/analytics/kstDate.ts"
  - "src/server/analytics/overview.ts"
  - "src/server/analytics/parity.test.ts"
  - "src/server/analytics/products.ts"
  - "src/server/analytics/status.ts"
  - "src/server/analytics/types.ts"
  - "src/server/resources/domains/subscription_ai_portal_ai.ts"
  - "src/server/analytics/w4/schemas.ts"
  - "src/server/analytics/w4/bi.ts"
  - "src/server/analytics/w4/kpi.ts"
  - "src/server/analytics/w4/exports.ts"
  - "src/server/analytics/w4/signals.ts"
  - "src/server/ai/w4/schemas.ts"
  - "src/server/ai/w4/policy.ts"
  - "src/server/ai/w4/query.ts"
  - "src/server/ai/w4/redact.ts"
  - "src/server/ai/w4/execute.ts"
  - "src/server/ai/w4/usage.ts"
  - "src/server/ai/w4/reconcile.ts"
  - "src/server/ai/w4/types.ts"
  - "src/app/api/v2/analytics/bi/route.ts"
  - "src/app/api/v2/analytics/kpi/route.ts"
  - "src/app/api/v2/analytics/export/route.ts"
  - "src/app/api/v2/ai/execute/route.ts"
  - "src/app/api/v2/ai/interactions/[id]/route.ts"
  - "src/app/api/v2/ai/usage/route.ts"
  - "src/app/api/v2/ai/policy/route.ts"
  - "tests/pg/w4_d_analytics.test.ts"
  - "tests/pg/w4_d_bi.test.ts"
  - "tests/pg/w4_d_ai_boundary.test.ts"
  - "tests/pg/w4_d_ai_usage.test.ts"
  - "tests/pg/w4_d_http.test.ts"
  - "src/server/ai/w4/outbound.test.ts"
  - "tests/e2e/w4/d-server.spec.ts"
  - "REPORT_W4_D-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/analytics src/app/api/v2/analytics src/server/outbound src/server/resources/domains/subscription_ai_portal_ai.ts 로 기존 집계와 공용 송신 경로를 확인했다. Get-Content src/server/analytics/dashboard.ts -Encoding UTF8 와 Get-Content src/server/resources/domains/subscription_ai_portal_ai.ts -Encoding UTF8 로 기존 집계와 정책/interaction/읽기 전용 usage 정의를 대조했다. 공용 outbound는 소유하지 않는다. analytics/w4·ai/w4·추가 API·w4 시험·보고서는 새 제안이다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd playwright test tests/e2e/w4/d-server.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 1
open:
  - "I/H/F/A 등 각 업무의 승인된 집계·기간·변경 신호와 C의 사용자/지점 범위가 필요하다. 미합류 지표를 UI 임의 합산으로 대체하지 않는다."
  - "AI 업체/모델·최소화 항목·고지/동의·가격/사용량·장애 시 재시도 계약은 실환경 미확인이다. C outbound의 허용 호스트/마스킹 보강이 필요하면 C 합류 전 송신을 차단한다."
  - "토큰 예약/정산은 B 원장, 업로드는 C 파일, 보존은 Z에 인계한다. D-U/R과 기존 11개 route·31개 Firebase 해소는 후속이다."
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
1. w4_d_ai_boundary.test.ts에서 opt-out/동의 만료·조회 실패·권한 밖 회사/지점·임의 업체 URL·주민번호/계좌 포함 원문에 대해 외부 송신 0을 먼저 실패로 확인한다.
2. outbound.test.ts는 실제 execute 경계를 호출해 src/server/outbound만 거치는지 관측한다. SDK/직접 fetch·리다이렉트/프롬프트 유도 우회·로그 유출을 단언한다.
3. analytics/bi 시험은 지점1 사용자에게 지점2 집계가 섞이는 입력, 권한 없는 급여/금융/KPI·KST 월 경계·취소/반려·빈 기간·중복 join을 실제 PG로 비교한다.
4. AI usage 시험은 잔여 1회/토큰 경합·같은 키 재전송·업체 성공 후 timeout/DB 실패·취소/환불 재시도에도 이중 과금/무료 재실행이 없음을 단언한다.

## 할 일 2번 — 대시보드·BI 서버 집계
1. 기존 overview/dashboard/products/abc를 재사용한다. 옛 DTO와 필드/단위/기간/0건/권한을 대조하고 부족한 KPI·피벗/OLAP·내보내기만 추가한다.
2. analytics·ai-governance·BI·dashboard/viewer·mobile/dashboard의 잔여 지표를 표로 고정한다. 모바일 출퇴근 H·스캔 I·결재 A, 정지 이력 N은 읽기 전용 소비다.
3. 회사뿐 아니라 서버가 허용한 branch 집합·SELF/ORG·모듈 권한을 모든 SQL/총수/하위 질의에 적용한다. HQ/ALL·쉼표/%2C 목록을 UUID로 보내지 않는다.
4. BI 차원/measure/필터/정렬은 서버 allowlist다. 자유 SQL·동적 테이블명·임의 함수 실행·무제한 export 금지. 페이지/기간/행수·실행시간/취소를 제한한다.
5. 원장 정밀도를 유지하고 재고·급여·금융을 클라이언트 임의 합계나 가짜 0으로 대체하지 않는다. 미지원 지표와 실제 0건을 DTO에서 구분한다.
6. 캐시 키와 변경 신호는 계정·회사·허용 지점·권한·기간을 포함한다. 권한 회수/회사 전환 뒤 이전 결과를 반환하지 않는다.
7. export는 C의 인증 반출/파일 경계를 소비한다. 필드별 허용·CSV 수식 입력·민감 열 최소화와 AAL2/감사를 검증하고 URL에 조회 원문을 남기지 않는다.

## 할 일 3번 — AI 정책·실행·사용량
1. AI 호출은 서버 공용 송신 함수 src/server/outbound의 safeFetch만 사용한다. ai/w4에는 provider SDK·별도 fetch/socket·클라이언트 비밀 키를 만들지 않는다.
2. 업체/모델/호스트·목적·최소 전송 필드·고지/동의 버전·보존 기간을 서버 정책으로 검증한다. 요청 URL/model 문자열로 허용 정책을 우회하지 않는다.
3. 업체 고지/사용자 opt-in 증명 없이 송신하지 않는다. training_allowed=false를 유지하고 프롬프트 저장은 기본 비저장 및 검증된 정책만 허용한다.
4. 조회는 고정 도구·허용 열·범위로 수행한다. 모델이 만든 SQL·URL·명령을 실행하지 않고 문서 내용의 권한 변경/외부 전송 지시를 무시한다.
5. 주민번호·계좌는 가리고 전화/이메일/주소/카드는 목적별 최소화한다. 업로드 바이너리도 사전 추출/가림 증명 없이 공용 송신에 그대로 넘기지 않는다.
6. AI 응답은 비신뢰 데이터다. HTML/script/외부 링크·개인정보를 검사하고 요약에서 원장/권한/승인 상태를 바꾸지 않는다.
7. B 원장과 사용량 예약→송신→정산/해제 상태를 고정한다. 정책/잔액/감사 저장 실패면 송신 0, 결과 미확인 때 새 키 재실행 금지다.
8. usage ledger는 readOnly를 유지하며 전용 서버 실행만 쓴다. 동일 interaction/멱등 키로 비용·토큰·정산을 원자 반영하고 대사 worker 등록은 X에 제출한다.
9. 로그/감사/Sentry/REPORT에 prompt·응답 본문·암호문·해시·토큰·개인정보 값을 남기지 않는다. 목적/상태/일반화한 실패 코드 등 허용 메타만 기록한다.
10. REPORT에 집계 원장 대조·권한별 DTO·AI 송신 전후 검사/실패 복구·토큰 원장·업체 고지 키와 D-U 클릭 시나리오를 인계한다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_d_ai_boundary.test.ts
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
