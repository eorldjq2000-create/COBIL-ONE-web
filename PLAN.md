---
intent: "W4 잔여·운영 Z-S — 설정·감사·보존·지원 — 실제 파기는 객체 삭제까지"
risk: high
bundle: "보존·법적 보류·파기 승인·객체 삭제와 증명서는 같은 자원 상태를 공유하므로 실제 삭제 성공과 재시도를 한 계약에서 검증해야 한다."
owns:
  - "scripts/backup/fixtures/exit-one.mjs"
  - "scripts/backup/fixtures/failed-service.mjs"
  - "scripts/backup/measure-stream.mjs"
  - "scripts/backup/prune-backups.mjs"
  - "scripts/backup/restore-drill.mjs"
  - "scripts/backup/run-backup.mjs"
  - "scripts/backup/runtime.mjs"
  - "src/app/api/v2/destruction-jobs/[id]/approve/route.ts"
  - "src/app/api/v2/destruction-jobs/[id]/execute/route.ts"
  - "src/app/api/v2/destruction-jobs/route.ts"
  - "src/app/api/v2/impersonation/approvals/route.ts"
  - "src/app/api/v2/impersonation/sessions/[id]/end/route.ts"
  - "src/app/api/v2/impersonation/sessions/route.ts"
  - "src/app/api/v2/legal-holds/[id]/release/route.ts"
  - "src/app/api/v2/legal-holds/route.ts"
  - "src/server/backup/auditLog.ts"
  - "src/server/backup/backup.unit.test.ts"
  - "src/server/backup/backupService.ts"
  - "src/server/backup/backupStore.ts"
  - "src/server/backup/cli.unit.test.ts"
  - "src/server/backup/crypto.ts"
  - "src/server/backup/cryptoStream.ts"
  - "src/server/backup/databaseSafety.ts"
  - "src/server/backup/localBackupStore.ts"
  - "src/server/backup/manifest.ts"
  - "src/server/backup/pgCommand.ts"
  - "src/server/backup/pgConnection.ts"
  - "src/server/backup/r2BackupStore.ts"
  - "src/server/backup/r2BackupStore.unit.test.ts"
  - "src/server/backup/restoreService.ts"
  - "src/server/backup/retention.ts"
  - "src/server/backup/storeHelper.ts"
  - "src/server/backup/stream.unit.test.ts"
  - "src/server/backup/types.ts"
  - "src/server/operations/w4/schemas.ts"
  - "src/server/operations/w4/settings.ts"
  - "src/server/operations/w4/audit.ts"
  - "src/server/operations/w4/privacy.ts"
  - "src/server/operations/w4/support.ts"
  - "src/server/operations/w4/notices.ts"
  - "src/server/operations/w4/compliance.ts"
  - "src/server/operations/w4/types.ts"
  - "src/server/destruction/w4/schemas.ts"
  - "src/server/destruction/w4/plan.ts"
  - "src/server/destruction/w4/reserve.ts"
  - "src/server/destruction/w4/worker.ts"
  - "src/server/destruction/w4/objects.ts"
  - "src/server/destruction/w4/finalize.ts"
  - "src/server/destruction/w4/types.ts"
  - "src/app/api/v2/operations/settings/route.ts"
  - "src/app/api/v2/operations/audit/route.ts"
  - "src/app/api/v2/operations/access-logs/route.ts"
  - "src/app/api/v2/operations/compliance/route.ts"
  - "src/app/api/v2/operations/privacy-requests/route.ts"
  - "src/app/api/v2/operations/support/route.ts"
  - "src/app/api/v2/operations/notices/route.ts"
  - "src/app/api/v2/operations/backups/route.ts"
  - "src/app/api/v2/operations/backups/restore-drills/route.ts"
  - "src/app/api/v2/operations/destruction-jobs/[id]/status/route.ts"
  - "tests/pg/w4_z_http.test.ts"
  - "tests/pg/w4_z_destruction.test.ts"
  - "tests/pg/w4_z_hold_race.test.ts"
  - "tests/pg/w4_z_backup.test.ts"
  - "tests/pg/w4_z_support.test.ts"
  - "tests/e2e/w4/z-server.spec.ts"
  - "REPORT_W4_Z-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/backup src/server/impersonation src/app/api/v2/destruction-jobs src/app/api/v2/legal-holds src/app/api/v2/impersonation scripts/backup 로 기존 경로를 열거했다. Get-Content -LiteralPath A:/lanes/pgr2int/src/app/api/v2/destruction-jobs/[id]/execute/route.ts 에서 PURGED/DESTROYED 변경 후 증명서를 만들지만 저장소 삭제 호출이 없음을 확인했다. backup/index.ts와 공용 impersonation 가드는 제외한다. operations/w4·destruction/w4·추가 API·w4 시험·보고서는 새 제안이다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd playwright test tests/e2e/w4/z-server.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 1
open:
  - "객체 저장소의 실제 삭제/부재 검증 API와 보존·파기 SQL/outbox 상태는 C, 실행기 등록은 X가 직렬 통합한다. 공용 storage/outbound 수정은 Z owns가 아니다."
  - "portal/privacy/support 혼재 정의는 X→C, system-notices 정의는 G에 정책을 제출한다. 공용 impersonation 가드·감사 기반 수정 요청은 C에 제출한다."
  - "승인된 시험 버킷/별도 복구 DB·실제 PG/R2·운영 스케줄/키 정책은 미확인이다. 실제 객체 삭제 확인 없이는 파기 완료가 아니다."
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
R2/Workers 관련 구현 전 C:/Users/cs376/.agents/skills/cloudflare/SKILL.md와 workers-best-practices/SKILL.md를 읽는다. 배포는 이 계약 범위가 아니다.

## 할 일 1번 — 실패하는 시험 먼저
1. w4_z_destruction.test.ts는 삭제 대상 객체를 승인된 격리 시험 버킷에 만든다. 현재 execute 뒤 객체가 남고 증명서가 나오는 실패를 먼저 재현한다.
2. 삭제 403/500/timeout·두 번째 객체 실패·DELETE 성공 후 DB 저장 실패·동시 worker/재요청을 넣고 미삭제 객체의 DESTROYED/전체 COMPLETED/완료 증명서 0을 단언한다.
3. w4_z_hold_race.test.ts는 hold 생성/해제와 삭제 예약의 동시 요청을 실제 두 PG 연결로 경쟁시킨다. hold가 먼저 유효하면 외부 삭제 0이다.
4. backup 시험은 원본/운영 DB 복구 거부·잘못된 환경/키·불완전 manifest·복호화 실패·전송 실패를 단언한다. 정상 별도 DB 복구의 행/제약/정합 검증도 포함한다.
5. HTTP 시험은 고객 승인 없는 대리접속·만료·권한 없는 감사/개인정보 반출·타 회사 지원 요청 거부와 정상 AAL1/AAL2 흐름을 구분한다.

## 할 일 2번 — 실제 객체 삭제와 보존
1. 기존 execute는 DB 상태만 바꾼다. 승인→삭제 예약/outbox→실제 저장소 삭제→부재 검증→메타 완료/증명서로 바꾸고 단순 PURGED 갱신을 파기로 세지 않는다.
2. 요청자와 승인자를 분리하고 서버 권한+AAL2를 강제한다. 대상·보존기한·법적 보류·회사/지점·객체 소유를 서버에서 다시 계산하며 임의 bucket/key 입력 금지다.
3. hold와 삭제 예약은 같은 자원 잠금/DB 프로토콜로 직렬화한다. 삭제 예약 후 새 hold를 무조건 승인하지 않고 명시 충돌로 돌려보낸다. 정책/SQL은 C에 제출한다.
4. 파기 예약 대상은 다운로드/재연결/새 버전 참조를 막는다. 승인 뒤 새 참조나 보존기한 변경이 생기면 재평가하고 허용 없는 삭제를 진행하지 않는다.
5. 삭제 worker는 X lease/재시도/DEAD 규칙을 소비한다. 외부 I/O와 PG는 분산 트랜잭션으로 가장하지 않고 예약·삭제·최종 반영 단계를 복구 가능한 상태로 남긴다.
6. 원본·미리보기·파생/복제 객체와 미완료 업로드를 식별한다. 삭제는 C storage adapter를 읽기 전용 소비하며 외부 호출은 src/server/outbound만 사용한다.
7. DELETE 반환만으로 끝내지 않는다. 인증된 HEAD/list 등 승인된 확인으로 실제 부재를 증명한다. 403/timeout을 404/삭제 성공으로 해석하지 않는다.
8. 삭제 뒤 DB 실패는 객체를 되살리지 않고 같은 예약 식별자로 부재 확인 후 수렴시킨다. 객체 키 재사용/다른 버전 오삭제를 금지하고 generation/버전이 있으면 결속한다.
9. 미삭제/보류/실패 항목이 남으면 전체 파기 완료와 전체 완료 증명서를 발급하지 않는다. 항목별 결과·실패 코드는 개인정보 없는 허용 열로만 조회한다.
10. 최종 증명서는 실제 삭제 확인 항목과 보존 예외/잔여 범위를 정확히 담고 멱등 키로 하나만 만든다. 원본 파일명·키·토큰·해시·개인정보 값을 싣지 않는다.
11. 백업/복제본 보존기간과 복구 후 재노출 차단을 별도로 확인한다. 잔존 사본이 있으면 전체 영구 파기라고 표기하지 않으며 만료/삭제 근거가 닫혀야 종료다.

## 할 일 3번 — 운영·설정·감사·지원
1. settings는 회사/정책/권한·통합 설정의 허용 필드와 권한을 고정한다. 서버 환경변수 값·비밀 참조·암호문을 브라우저로 읽거나 자유 JSON에 저장하지 않는다.
2. 감사/접속 조회·검토·보존/준수 집계는 append-only PG 감사 기반을 소비한다. 옛 WORM 해시 체인과 비교하고 수정/삭제 기능을 새로 열지 않는다.
3. 대리접속은 고객 승인·범위·만료·종료·운영자 AAL2·읽기 전용과 민감 경로 차단을 유지한다. 감사 저장 실패 시 조회/접속을 허용하지 않는다.
4. 개인정보 접근/정정/삭제/처리정지와 반출은 본인 확인·최소 허용 열·기한·감사·다운로드 권한으로 묶는다. C exports 변경이 필요하면 정확한 실패 입력과 요청을 제출한다.
5. 고객지원 접수/조회/답변은 내부 G helpdesk와 별도 정책이다. 타 회사·내부 댓글 노출을 막고 메일/알림은 공용 송신과 outbox로 전달한다.
6. 시스템 공지의 공개범위/기간/읽음·회사 없는 경계는 G 정의와 C 익명 인증 경계 인계 뒤 검증한다. 일반 고객에게 운영자 쓰기를 열지 않는다.
7. 백업 실행/이력·복구 drill API는 기존 backup 서비스를 사용한다. 원본/운영 DB 대상 금지·별도 승인 DB·암호화·키 분리·무결성·보존/정리·실제 복구 정합을 확인한다.
8. scripts/backup은 포그라운드로 실행하고 비밀 접속문자열/덤프/고객 데이터를 REPORT·로그에 저장하지 않는다. 스케줄 등록/삭제는 X에 제출한다.
9. REPORT에 객체 삭제 단계별 실패/복구·PG와 저장소 관측·보존 예외·감사/설정/지원/백업 API 인계 및 Z-U/R 잔여를 적는다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_z_destruction.test.ts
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
