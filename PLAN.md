---
intent: "W4 확장 흐름 G-S — 그룹웨어·프로젝트·렌탈"
risk: high
bundle: "일정 참석·문서 버전·프로젝트 공수·렌탈 청구가 부모 상태와 하위 원장 불변식을 공유하므로 추가 전용 action을 함께 고정해야 한다."
owns:
  - "src/server/resources/domains/groupware_service_board.ts"
  - "src/server/resources/domains/groupware_service_doc_noti.ts"
  - "src/server/resources/domains/groupware_service_helpdesk.ts"
  - "src/server/resources/domains/groupware_service_rental.ts"
  - "src/server/resources/domains/master2_project.ts"
  - "src/server/groupware/w4/schemas.ts"
  - "src/server/groupware/w4/calendar.ts"
  - "src/server/groupware/w4/meetings.ts"
  - "src/server/groupware/w4/messages.ts"
  - "src/server/groupware/w4/tasks.ts"
  - "src/server/groupware/w4/projects.ts"
  - "src/server/groupware/w4/timesheets.ts"
  - "src/server/groupware/w4/documents.ts"
  - "src/server/groupware/w4/rental.ts"
  - "src/server/groupware/w4/rentalBilling.ts"
  - "src/server/groupware/w4/helpdesk.ts"
  - "src/server/groupware/w4/notifications.ts"
  - "src/server/groupware/w4/types.ts"
  - "src/app/api/v2/groupware/calendar/[id]/participants/route.ts"
  - "src/app/api/v2/groupware/meetings/[id]/act/route.ts"
  - "src/app/api/v2/groupware/messages/[id]/read/route.ts"
  - "src/app/api/v2/groupware/tasks/[id]/act/route.ts"
  - "src/app/api/v2/groupware/projects/[id]/act/route.ts"
  - "src/app/api/v2/groupware/timesheets/[id]/act/route.ts"
  - "src/app/api/v2/groupware/documents/[id]/versions/route.ts"
  - "src/app/api/v2/groupware/rental-contracts/[id]/act/route.ts"
  - "src/app/api/v2/groupware/rental-contracts/[id]/bill/route.ts"
  - "src/app/api/v2/groupware/rental-contracts/[id]/deposit/route.ts"
  - "src/app/api/v2/groupware/helpdesk/[id]/act/route.ts"
  - "src/app/api/v2/groupware/notifications/[id]/read/route.ts"
  - "src/app/api/v2/groupware/assets/overview/route.ts"
  - "tests/pg/w4_g_http.test.ts"
  - "tests/pg/w4_g_collaboration.test.ts"
  - "tests/pg/w4_g_documents.test.ts"
  - "tests/pg/w4_g_projects.test.ts"
  - "tests/pg/w4_g_rental.test.ts"
  - "tests/pg/w4_g_helpdesk.test.ts"
  - "tests/e2e/w4/g-server.spec.ts"
  - "REPORT_W4_G-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/resources/domains/groupware_service_board.ts src/server/resources/domains/groupware_service_doc_noti.ts src/server/resources/domains/groupware_service_helpdesk.ts src/server/resources/domains/groupware_service_rental.ts src/server/resources/domains/master2_project.ts 로 기존 5파일을 확인했다. Get-Content 로 calendar-participants·doc-versions·helpdesk-assignments·rental-deposits 및 invoice-links의 readOnly를 확인했다. groupware/w4·명시 action API·시험·보고서는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd playwright test tests/e2e/w4/g-server.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "1차 안티가 22분 만에 tsc 실행 중 종료 — REPORT 없음, 계약 verify 미완. 산출물은 wip 커밋."
open:
  - "렌탈 청구·송장·보증금 원장은 F/B 인계, 자산 대시보드는 Q/H/L 인계가 필요하다. 미합류 기능은 G 전체 완료로 세지 않는다."
  - "문서 파일 권한/AVAILABLE 확인은 C, 보존/hold는 Z, 변경 신호/작업 등록은 C/X가 직렬 통합한다."
  - "H의 wbs-timesheet는 G 프로젝트/공수 action을 읽기 전용 소비한다. G-U/R과 기존 30개 route·35개 Firebase 해소는 후속이다."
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
1. w4_g_documents.test.ts에서 같은 current_version을 본 두 동시 추가가 서로 덮어쓰는 실패를 재현한다. 한 번 성공·한 번 충돌 또는 서로 다른 연속 버전만 허용한다.
2. 타 회사 파일/폴더·권한 없는 메시지·비참석자 회의·다른 직원 읽음 처리에 대해 응답 노출/쓰기 0을 실제 RLS로 단언한다.
3. w4_g_rental.test.ts에서 같은 계약·청구주기 동시 실행과 보증금 반환 재시도로 송장/전표/원장 중복 0, F 실패 시 부분 확정 0을 단언한다.
4. w4_g_projects와 helpdesk에서 승인 공수 정정·마감 티켓 댓글/재배정·역전 기간·음수 공수·권한 실패를 먼저 실패시킨다.

## 할 일 2번 — 일정·문서·프로젝트
1. 공지 CRUD·대상 지점/공개범위·첨부·번역 작업의 기존 서버 기능과 잔여 기능을 항목별 대조한다. author/organizer/sender/member는 로그인 신원으로 검증한다.
2. calendar action은 참석자 추가/응답과 일정 상태를 부모 잠금 안에서 검증한다. 회의 생성/시작/종료·참석·쪽지/읽음·업무 상태/담당자도 권한을 재검사한다.
3. 메시지/문서의 회사 일치만으로 전 직원에게 공개하지 않는다. 참여자·폴더 ACL·공개범위·다운로드 권한을 허용 열과 함께 검사한다.
4. doc-versions는 추가 전용 action으로만 만든다. 기존 file_object_id 열을 사용하고 AVAILABLE·회사·소유/목적·허용 크기·용량을 확인한다.
5. 부모 current_version 증가·새 버전·감사·신호는 같은 트랜잭션이다. 기존 버전 내용/파일을 바꾸지 않고 교체는 새 버전으로 남긴다.
6. 태그/폴더 권한/보존 열이 없으면 임의 JSON/이름 필드에 넣지 않는다. 정의·SQL·허용 응답 변경을 C에 제출하고 Z의 hold를 준수한다.
7. projects 예산/수주·마일스톤·상태 사유 및 공수 제출/승인/정정의 입력/권한/기간을 고정한다. 종료 프로젝트/기간 밖 구성원·타 프로젝트 task 연결을 거부한다.
8. calendar-participants·doc-versions 등 readOnly 자원을 범용 POST 가능하게 바꾸지 않는다. 현재 R 경로의 우회도 C 공용 가드 합류 후 함께 시험한다.

## 할 일 3번 — 렌탈·헬프데스크·알림
1. 렌탈 자산 예약/개시/중지/반납·종료와 상태 이력을 원자적으로 처리한다. 동일 자산의 겹치는 활성 계약과 이중 반납을 막는다.
2. 청구일 29/30/31·윤년·KST 자정·중도 개시/종료·주기 재실행 규칙을 F/B와 고정한다. 정책 부재를 임의 월말/금액으로 채우지 않는다.
3. rental-invoice-links·rental-deposits는 전용 action에서 F/B의 같은 PoolClient 원장 함수를 호출한다. 고객 구독 결제와 렌탈 매출을 혼용하지 않는다.
4. 외부 효과는 outbox로 분리하며 발행 실패를 PAID/성공으로 표시하지 않는다. 결제/환불 재처리에도 원장 효과는 한 번이다.
5. helpdesk 배정/재배정·상태·마감·분류/만족도/정산·통계를 정의한다. 종료 티켓의 불변식과 내부 댓글 노출 범위를 유지한다.
6. notification read는 수신자 본인만 허용하고 action_url은 같은 출처의 허용 업무 경로만 받는다. javascript·외부 URL·인코딩 우회를 거부한다.
7. 알림/기기 token은 원문 응답·로그 금지다. 이벤트 수신·활동 신호는 실제 resource_type과 회사/수신자 범위로 C/X에 등록 요청한다.
8. 자산 개요는 Q/H/L의 검증된 UUID 집계를 소비한다. 차량·퇴직 이관·부품 차감을 임의 CRUD나 UI 합산으로 대신하지 않는다.
9. system-notices 정의는 doc_noti 파일에 있어 G 단독 수정이다. Z는 공개범위/기간 정책을 제출하고 G 반영 후 Z endpoint로 수용 검증한다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_g_documents.test.ts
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


## 이어받기 (attempt 2, 안티) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 산출물(그룹웨어 서버·API·PG 시험 6개·E2E)은 wip 커밋에 있다.
1. `git log -3 --stat` 을 보고 계약 할 일 중 **아직 안 된 항목만** 끝까지 구현한다. 할 일 번호별로 됨/안 됨 표를 REPORT 첫 절에.
2. Playwright 는 실제 HTTP+PG 로. page.route·route.fulfill·page.evaluate(fetch) 로 /api/v2 를 꾸미지 마라. WSL 종료·Docker 재시작 금지.
3. 계약 verify 를 그대로 포그라운드로 끝까지 돌리고, 추가로 단위 전체 `npx vitest run` 과 PG 전체. 부분 실행으로 통과라 쓰지 마라. 요약 줄 원문을 REPORT 최종 검증 절에. 커밋하지 마라.

## W4 합류 보정 (attempt 3) — 이 절만 하면 된다
설계 문서는 읽지 마라. 이 레인에 통합 브랜치(rebuild/pgr2-int)가 방금 병합됐다 — P-S 구매·I-S 재고·S-S 영업·T-S 무역·B-S·X-S·U-S·Z-S·D-S·B-U·I-U·S-U 가 들어 있다.
1. **503 막음 해제**: 이 레인 코드의 `*_REQUIRED`·`*_UNSUPPORTED` 503 중 지금 저장소에 있는 함수로 연결할 수 있는 것은 실제 연결로 바꾸고, 그 시험을 503 단언에서 성공 흐름 단언으로 바꾼다(롤백·동시성·권한 거부+부수효과 0 포함). 아직 없는 묶음 때문에 못 하는 것만 REPORT 에 "남은 막음" 표(코드 파일:줄 | 기다리는 묶음)로.
2. **깨진 기존 시험**: 단언을 지우거나 느슨하게 하지 말고 동등 이상으로 전환한다. 의도된 동작 변경이면 이 계약의 원래 할 일 줄을 인용한다. 인용 못 하면 회귀로 보고 코드를 고친다.
3. 아래 레인별 항목.
4. 검증 — 포그라운드, Postgres 127.0.0.1:5432 확인 후, 하나라도 빠지면 미완료: `npx tsc --noEmit`, 단위 전체 `npx vitest run`, UI `npx vitest run -c vitest.ui.config.mts`, PG 전체 `npx vitest run -c vitest.pg.config.mts`, client-secret-guard·error-leak-guard·line-guard. 요약 줄 원문을 REPORT 최종 검증 절에. 부분 실행으로 통과라 쓰지 마라. 커밋 금지. BOM 없이. 비밀값 출력 금지. WSL 종료·Docker 재시작 금지.
- 통합 브랜치 병합 뒤 깨진 시험이 있으면 고친다. 렌탈 청구·보증금의 멱등성(같은 키 재요청 1회 반영)과 회사 격리(다른 회사 id → 404/403 + 부수효과 0) 시험이 없으면 추가.
- **가짜 UUID 제거**: 송장 연결 invoice_id·보증금 journal_entry_id 를 무작위로 만들지 마라. 원장 함수가 없으면 해당 동작을 503 `LEDGER_INTEGRATION_REQUIRED` 로 막고, 입력 스키마에서 journal_entry_id 를 뺀다.
- **청구액은 서버가 정한다**: 본문 amount_krw 를 받지 마라. billing_date 를 계약 기간·billing_cycle 로 검증, 달력에 없는 날짜는 400.
- **자산 점유**: 겹침 검사에 SUSPENDED 포함, RESUME 때 재검사, DRAFT 종료 시 자산 상태 유지. 상태 이력 행 추가.
- **권한**: 쪽지 스레드 참여자 검사, 문서 폴더 ACL, 파일 소유·목적·크기 검사. 공수 정정은 제자리 UPDATE 금지 — SUBMITTED 로 되돌려 재승인.
- **알림 URL 허용목록**: `new URL(x, 자기 origin)` 으로 풀어 origin 동일 + 업무 경로 접두사만 허용. `/\host`·탭 낀 javascript: 거부 시험.
- **시험**: 렌탈 동시 요청 Promise.all, 같은 키 재요청, 타사 id 404 + 행 수 불변, 지점 격리. g-server.spec.ts 는 실제 Next 서버를 거치게 바꾸거나 PG HTTP 시험으로 옮기고, 200줄 이하·trace/screenshot off.
- REPORT 표를 실제 상태대로 정정(3-2·3-3·3-9 누락 표기).
