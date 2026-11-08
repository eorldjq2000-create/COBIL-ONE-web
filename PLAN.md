---
intent: "W4 확장 흐름 T-S — 무역·수입·EDI"
risk: high
bundle: "무역 문서 검증과 수입원가·EDI 업무 생성은 같은 회사 문서와 멱등 상태를 공유하므로 검증·확정·재전송 경계를 한 묶음으로 고정한다."
owns:
  - "tests/pg/pgr8_r4_edi_partners.test.ts"
  - "tests/pg/pgr3_9_flow.test.ts"
  - "tests/pg/pgr3_2_registry.test.ts"
  - "src/server/resources/domains/sales_purchase_trade.ts"
  - "src/server/resources/domains/subscription_ai_portal_edi.ts"
  - "src/server/trade/w4/schemas.ts"
  - "src/server/trade/w4/imports.ts"
  - "src/server/trade/w4/landedCost.ts"
  - "src/server/trade/w4/foreignSettlement.ts"
  - "src/server/trade/w4/documents.ts"
  - "src/server/trade/w4/letterOfCredit.ts"
  - "src/server/trade/w4/types.ts"
  - "src/server/edi/w4/schemas.ts"
  - "src/server/edi/w4/credentials.ts"
  - "src/server/edi/w4/receive.ts"
  - "src/server/edi/w4/validate.ts"
  - "src/server/edi/w4/confirm.ts"
  - "src/server/edi/w4/ack.ts"
  - "src/server/edi/w4/send.ts"
  - "src/server/edi/w4/outbox.ts"
  - "src/server/edi/w4/types.ts"
  - "src/app/api/v2/trade/imports/route.ts"
  - "src/app/api/v2/trade/imports/[id]/customs/route.ts"
  - "src/app/api/v2/trade/imports/[id]/allocate/route.ts"
  - "src/app/api/v2/trade/imports/[id]/settle/route.ts"
  - "src/app/api/v2/trade/documents/[id]/extract/route.ts"
  - "src/app/api/v2/trade/documents/[id]/review/route.ts"
  - "src/app/api/v2/trade/letters-of-credit/[id]/check/route.ts"
  - "src/app/api/v2/edi/partners/[id]/credentials/route.ts"
  - "src/app/api/v2/edi/documents/receive/route.ts"
  - "src/app/api/v2/edi/documents/[id]/validate/route.ts"
  - "src/app/api/v2/edi/documents/[id]/confirm/route.ts"
  - "src/app/api/v2/edi/documents/[id]/ack/route.ts"
  - "src/app/api/v2/edi/documents/[id]/send/route.ts"
  - "tests/pg/w4_t_http.test.ts"
  - "tests/pg/w4_t_imports.test.ts"
  - "tests/pg/w4_t_edi.test.ts"
  - "tests/pg/w4_t_trade_documents.test.ts"
  - "tests/pg/w4_t_outbox.test.ts"
  - "tests/e2e/w4/t-server.spec.ts"
  - "REPORT_W4_T-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/resources/domains/sales_purchase_trade.ts src/server/resources/domains/subscription_ai_portal_edi.ts 로 기존 두 정의를 확인했다. Get-Content src/server/resources/domains/subscription_ai_portal_edi.ts -Encoding UTF8 와 sales_purchase_trade.ts 열람에서 secret_ref 숨김과 landed-cost-allocations 읽기 전용을 확인했다. 나머지 w4 모듈·명시 API·시험·보고서는 새 제안 경로이며 존재나 통과를 주장하지 않는다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && npx.cmd vitest run --configLoader native src/server && npx.cmd playwright test tests/e2e/w4/t-server.spec.ts --project=chromium --workers=1 && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "2차 안티가 PG 일부(w4_t_)만 돌리고 전체 통과라 보고. 실제 PG 전체는 12건 실패: pgr3_2_registry 2, pgr3_9_flow 5(edi-documents 범용 API 405·404), pgr8_r4_edi_partners 3(생성 400, edi_partner.mapping 등록 누락, secret_ref)."
  - "코덱스가 사용 한도로 중단(11-09 05:52). 작업물 33파일은 wip 커밋 4d97838f 에 누적. 최종 검증 전."
open:
  - "P 발주·I 입고/수불·F 외화/원가·B EDI 비용의 함수/DTO/잠금 순서 인계가 필요하다. 같은 PoolClient 참여가 불가능하면 원자 확정은 차단이다."
  - "EDI 파트너별 서명·포맷·전송 채널·ACK 규격과 실환경은 미확인이다. D의 AI 실행 및 C 파일 서버 인계 전 OCR 완료를 주장하지 않는다."
  - "범용 EDI CRUD의 우회 방지에 필요한 공용 정책은 C에 제출한다. T-U/R과 기존 40개 옛 route·60개 Firebase 해소는 후속 범위다."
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
1. w4_t_edi.test.ts에서 같은 회사·파트너·방향·메시지 식별자로 동시 수신/확정하여 업무문서와 ACK가 중복되는 실제 실패를 먼저 재현한다.
2. w4_t_imports.test.ts에서 두 번째 품목 실패·배부 합계 불일치·다른 회사 입고행·마감월 정산을 넣고 원가/수불/전표/감사가 반쪽 저장되지 않음을 단언한다.
3. w4_t_trade_documents.test.ts에서 동의 없음·타 회사 file_id·미완료 업로드·주민번호/계좌 포함 원문에 대해 외부 AI 송신 0을 먼저 단언한다.
4. w4_t_http.test.ts는 정상 입력의 실제 성공과 null·공백·%2C·쉼표 UUID·음수/0/정수범위 초과·중복·역순 ACK 거부를 실제 인증/RLS 경유로 확인한다.

## 할 일 2번 — EDI 검증·확정·송수신
1. 기존 자원은 edi-partners/item-maps/documents/acknowledgements다. CRUD 존재를 수신·업무 확정 완료로 세지 않는다.
2. credentials는 관리자 AAL2 쓰기 전용이다. 실제 비밀은 서버 환경변수만 사용하고 요청에는 승인된 참조만 받는다. credential_set 외 비밀·참조 값 응답 금지.
3. sftp/van/mapping 같은 자유 JSON에 비밀번호·개인키·임의 URL을 저장하지 못하게 strict schema를 둔다. 기존 값의 안전 이행은 C와 인계한다.
4. 수신 인증은 파트너별 서명/시각/nonce 재전송 규칙을 검증한다. 고객 세션·URL company_code만으로 외부 수신을 승인하지 않는다.
5. validate는 파일/포맷/필수 행/유효 품목 매핑/단위/거래처/회사·지점·기간을 검사하고, 오류 행을 조용히 버리지 않는다.
6. confirm은 부모와 대상 문서를 잠그고 상태·row_version 재검사 후 업무문서/행·감사·신호·ACK outbox를 같은 트랜잭션으로 만든다.
7. 같은 키/다른 본문은 409, 다른 키라도 같은 파트너 메시지는 중복 0이다. ACK 역순 수신으로 확정 상태를 되돌리지 않는다.
8. send/outbox는 X 공용 lease·재시도·DEAD 계약을 소비한다. 타임아웃은 결과 미확인으로 보존하고 파트너 조회/같은 식별자 재전송으로 확인한다.
9. 외부 채널은 src/server/outbound만 통과한다. 공용 함수가 지원하지 않는 SFTP/VAN을 개별 SDK/socket/fetch로 우회하지 않고 C/X에 필요한 경계를 제출한다.
10. 범용 R 전이·수정으로 검증/확정·ACK·비용을 우회하지 못하게 한다. 공용 before/transition 가드 보강은 C 합류 전 실패로 유지한다.

## 할 일 3번 — 수입·서류·인계
1. 발주/B/L/여러 품목→통관→부대비용 배부→입고원가→외화 정산을 연결한다. landed-cost-allocations의 readOnly를 풀어 직접 쓰게 하지 않는다.
2. 통화·환율 출처/적용일·소수 정밀도·배부 잔액 규칙을 P/I/F와 고정한다. 환율 없음은 거부하며 가짜 값·부동소수점 원가 산정 금지.
3. 같은 PoolClient로 수입 상태·배부행·원가·정산을 처리한다. 이미 확정된 입고는 승인된 정정 경로로만 바꾸고 수량/원가를 이중 반영하지 않는다.
4. 파일은 C의 upload-intent→같은 출처 업로드→complete 후 AVAILABLE file_id만 연결한다. 공개 URL·서명 URL을 원장 값으로 저장하지 않는다.
5. 서류 추출은 D-S의 승인된 AI 실행 경계를 소비한다. 업체 고지/동의·필요 항목 최소화·주민번호/계좌 가림 후에만 src/server/outbound로 송신한다.
6. OCR 결과는 신뢰하지 않은 제안이다. 원문 대비 필드 심사·통화/수량/LC 조건 불일치 차단 후 별도 확정하고 모델 응답으로 직접 원장을 쓰지 않는다.
7. UI 업체 고지와 기존 legacy-spec 행동 대응은 T-U 인계 항목이다. 이번 S에서 UI·옛 route·legacy-spec을 삭제하지 않는다.
8. REPORT에 endpoint별 입력/상태/권한/허용 열/오류·원장·FK·외부 효과와 T-U가 소비할 DTO·resource_type을 고정한다.

## 완료 판정 명령과 보고
첫 시험: npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_t_edi.test.ts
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
앞선 코덱스가 사용 한도로 중단한 작업을 이어받는다. 설계 문서는 읽지 마라.
1. `git log -6 --stat` 과 있으면 REPORT 파일을 먼저 보고, 이미 된 것은 다시 하지 말고 이 계약 할 일 중 남은 항목만 끝까지 구현한다.
2. 시험은 실제 HTTP+PG 로. Playwright 가 있다면 page.route·route.fulfill·page.evaluate(fetch) 로 /api/v2 를 꾸미지 마라. WSL 종료·Docker 재시작 금지.
3. 외부 EDI·관세·AI 호출은 src/server/outbound 의 safeFetch 로만. 자격증명 원문을 로그·응답·REPORT 에 쓰지 마라.
4. 단위 전체 `npx vitest run`·src/server·PG 전체·tsc·client-secret-guard·error-leak-guard·line-guard 를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 최종 검증 절에.


## 보정 (attempt 3, 안티) — 이 절만 하면 된다
설계 문서는 읽지 마라. 2차 산출물은 커밋돼 있다. 아래 12건만 고친다.
1. 먼저 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_2_registry.test.ts tests/pg/pgr3_9_flow.test.ts tests/pg/pgr8_r4_edi_partners.test.ts` 를 돌려 실패 원문을 REPORT 에 적는다.
2. 실패마다 판정해 REPORT 표(시험:줄 | 원인 | 의도된 변경/회귀 | 조치)로:
   - **회귀**(edi-partners 생성 400, edi_partner.mapping 등록 누락, secret_ref 노출 여부 등 계약이 바꾸라 하지 않은 것) → 코드를 고친다. 시험은 고치지 마라.
   - **의도된 변경**(이 계약 할 일에 명시된 것만 — 예: EDI 문서 쓰기를 범용 자원 API 에서 닫고 전용 경로로 옮김) → 계약 줄을 인용하고, 옛 단언을 지우지 말고 새 동작을 단언하게 바꾼다(범용 쓰기 405 + 부수효과 0, 같은 흐름을 전용 경로로 검사). 근거 줄을 인용할 수 없으면 회귀로 본다.
3. 검증(포그라운드, Postgres 확인 후, 하나라도 빠지면 미완료): tsc, 단위 전체 `npx vitest run`, **PG 전체** `npx vitest run -c vitest.pg.config.mts`(부분 실행 결과로 통과라 쓰지 마라), client-secret-guard·error-leak-guard·line-guard. 요약 줄 원문을 REPORT 최종 검증 절에. 커밋하지 마라.
