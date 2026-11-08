---
intent: "S-S"
risk: high
bundle: "CRM부터 견적·계약·수주·반품까지 원문과 금액을 보존하고 명함 OCR의 외부 송신을 같은 영업 서버 경계로 고정한다."
owns:
  - "src/server/resources/domains/sales_purchase_sales.ts"
  - "src/server/resources/domains/sales_purchase_sales_orders.ts"
  - "src/server/resources/domains/master2_crm.ts"
  - "src/app/api/v2/sales-orders/route.ts"
  - "src/app/api/v2/sales-orders/[id]/route.ts"
  - "src/app/api/v2/sales-orders/[id]/confirm/route.ts"
  - "src/server/documents/domains/sales.ts"
  - "src/app/api/v2/sales/quotations/[id]/convert/route.ts"
  - "src/app/api/v2/sales/contracts/[id]/act/route.ts"
  - "src/app/api/v2/sales/returns/route.ts"
  - "src/app/api/v2/sales/returns/[id]/act/route.ts"
  - "src/app/api/v2/sales/crm/[id]/act/route.ts"
  - "src/app/api/v2/sales/summary/route.ts"
  - "src/app/api/v2/crm/ocr/business-card/route.ts"
  - "src/app/api/v2/crm/ocr/business-card/[id]/route.ts"
  - "src/server/sales/quotation.ts"
  - "src/server/sales/pricing.ts"
  - "src/server/sales/contract.ts"
  - "src/server/sales/order.ts"
  - "src/server/sales/returns.ts"
  - "src/server/sales/crm.ts"
  - "src/server/sales/summary.ts"
  - "src/server/sales/schema.ts"
  - "src/server/sales/types.ts"
  - "src/server/sales/businessCardOcr.ts"
  - "src/server/sales/businessCardPayload.ts"
  - "src/server/sales/businessCardJob.ts"
  - "src/server/sales/businessCardSchema.ts"
  - "tests/pg/w4_s_http.test.ts"
  - "tests/pg/w4_s_atomicity.test.ts"
  - "tests/pg/w4_s_crm.test.ts"
  - "tests/pg/w4_s_returns.test.ts"
  - "tests/pg/w4_s_ocr.test.ts"
  - "tests/pg/w4_s_ocr_failure.test.ts"
  - "tests/pg/w4_s_scope.test.ts"
  - "tests/pg/fixtures/w4_s_api.ts"
  - "tests/pg/fixtures/w4_s_db.ts"
  - "REPORT_W4_S-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int ls-files src/server/resources/domains/sales_purchase_sales.ts src/server/resources/domains/sales_purchase_sales_orders.ts src/server/resources/domains/master2_crm.ts 및 git -C A:/lanes/pgr2int ls-files src/server/engines/approval src/server/engines/valuation src/server/documents src/app/api/v2/stock-receipts src/app/api/v2/sales-orders src/app/api/v2/engines/approval src/app/api/v2/engines/valuation 실행으로 기존 정의와 수주 route를 확인했다. rg -n -l -F '/api/crm/ocr/business-card' src apps scripts tests packages 및 rg -n -e 'safeFetch' -e 'isBinaryBody' src/server/outbound/send.ts 실행 후 Get-Content로 옛 OCR route와 cardOcrEngine.ts 및 공용 송신 본문을 읽었다. documents/domains/sales.ts, sales 아래 모듈과 route, v2 CRM OCR route, w4_s 시험과 fixture, REPORT는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/outbound && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_s_ && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr3_1 pgr4_0 pgr8_r1_quotations pgr8_r1_sales_purchase pgr8_r3_contracts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness && npm.cmd audit --omit=dev --json"
attempt: 2
prior_failure:
  - "1차가 기존 PG 시험 precision.test.ts 1건(기대 201 인데 400)을 깨뜨렸다 — 새 검증이 정상 입력을 거부하는지 판정 없이 끝냄."
open:
  - "C가 SQL/RLS·권한·문서 등록·범용 경로 우회 차단·공용 송신의 이미지 안전 처리/작업 지원을 합류해야 한다. src/server/outbound는 소비만 하며 변경 요청과 SQL/정의는 REPORT에 제출한다."
  - "명함 OCR은 필수다. 처리 업체/처리 항목/목적 고지와 송신 전 최소화·이미지 마스킹이 S-U/C에 실제 합류하기 전에는 외부 전송을 열지 않는다. B의 권리/토큰 예약·확정·보상 함수도 인계받는다."
  - "I 단가/재고·L 출하·Q 품질·F 미결/역분개·A 승인 합류와 실제 PG/인증 환경, partners-recruiting 외부 소비자는 미확인이다. 미합류를 영업 전체 완료로 보고하지 않는다."
---

## 실행 범위와 고정 규칙
영업·CRM·견적/수주/반품 서버 계약 초안이다. 이번 작업은 문서 작성뿐이며 아래 HTTP·PG·verify는 후속 구현자가 실행한다.
조사 기준은 위 HEAD다. 후속 구현은 별도 레인 루트에서만 하며 포그라운드로만 실행한다. 하위 에이전트 금지.
커밋·push 금지. 배포·미리보기 배포 금지. UTF-8 BOM 없이 쓰고 파일당 200줄 이하로 분리한다.
단언 삭제·압축·완화 금지, 기준선·예외 목록 완화 금지. 설계 문서 읽지 마라. 필요한 사실은 본문에 직접 적었다.
A:/lanes/_K_RULES.md 및 저장소 AGENTS.md·.agents/AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 화면 레인용 서버 수정 금지에서 이번 지시로 허용하는 범위는 위 owns의 서버 구현뿐이다. 공용 v2·UI·옛 route는 읽기 전용이다.
owns 밖 파일 추가·수정·삭제 금지. 새 분리 파일이 더 필요하면 소유권을 재고정한다. 기존 slotManifest.generated.ts 변경을 보존한다.
시작·종료 git status --short와 git diff --name-only를 보고한다. 새 의존성·Firebase 호환/이중 원장·옛 API 폴백·가짜 성공 금지.
DB 구현 전에 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md와 C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md를 읽는다.
Supabase Auth/Storage/RLS 연계 시 C:/Users/cs376/.agents/skills/supabase/SKILL.md도 읽는다. 표준 Postgres와 단일 RLS를 쓰고 전용 기능은 REPORT에 목록을 남긴다.

## 필요한 사실과 소유 경계
- 기존 POST /api/v2/sales-orders는 머리글+행 금액을 서버 계산하고 /[id]/confirm이 있다. 신규 생성/확정 엔진으로 중복 구현하지 않고 단가·여신·참조 검사를 보강한다.
- sales-order-lines·sales-return-lines·sales-fulfillment-links·crm-stage-histories는 범용 읽기 전용이다. 전용 action으로 원문/부모 상태를 검사하며 readOnly를 풀지 않는다.
- price-lists/price-rules는 I 소유 master2_item.ts, party-contacts는 I 소유 master2_party.ts에 있다. 정의·열 변경 요청은 I에 제출하고 S가 함께 소유하지 않는다.
- crm-leads의 normalized_email은 숨김 열이다. 거래처명은 legal_name/trade_name을 사용하고 CRM/연락처의 원문을 목록 응답에 추가하지 않는다.
- 기존 /api/crm/ocr/business-card는 Firebase system_config에서 키를 읽고 Firebase OCR 락/토큰을 사용한다. cardOcrEngine.ts는 외부 이미지 송신을 한다. 새 경로에서 이 구현을 재사용하지 않는다.
- src/server/outbound/send.ts의 safeFetch는 바이너리를 그대로 통과시키며 일반 JSON 정규식은 이미지/base64 개인정보를 지우지 못한다. 공용 함수를 호출했다는 사실만으로 이미지 안전성이 충족되지 않는다.
- C 단독: 마이그레이션·RLS/권한 공용부·자원/문서/target registry·도메인 aggregator/common·locale·메뉴·래칫·src/server/outbound·파일 공용부.
- REPORT의 C 제출 절에 SQL·제약/인덱스/RLS·등록 정의·공용 엔진 검증 hook·송신 정책과 실패 입력을 제출한다. 별도 migration/registry/locale 파일은 만들거나 소유하지 않는다.
- documents/domains/sales.ts는 견적 원자 저장 정의다. C의 /api/v2/d 경계로 등록하고 새 sales action 경로는 이 계약의 제안임을 표시해 정확한 DTO/상태표를 U에 인계한다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. 첫 명령은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_s_http.test.ts 이다. 시험 작성 후 실제 v2 route/defineRoute와 실제 PG로 기존 결함을 재현한다.
2. 견적 머리글+2행 중 두 번째 행 실패 때 머리글·행·합계·감사·신호 DML 0, 정상 저장 후 PG 합계 일치, 동시 견적→수주 변환 한 건을 단언한다.
3. 타 거래처/통화 품목·0/음수/정밀도 초과·여신 조회 실패·row_version 충돌·동일 키 다른 본문 거부와 원문 보존을 시험한다.
4. 부분 출하 수량보다 많은 반품, 다른 수주의 행, 재고/역분개 단계 실패 때 반품·재고·미결·감사 전체 롤백을 실제 PG로 단언한다.
5. OCR HTTP+PG 시험은 미고지/구버전 고지/마스킹 실패/타사 파일 때 외부 송신 0, PG 작업·과금 확정 0을 확인한다. 권한과 멱등 처리는 목으로 통과시키지 않는다.
6. 외부 업체 전송만 가짜 전송층에서 관측한다. 주민번호·계좌·주소·불필요 전화가 든 합성 명함으로 실제 전처리된 이미지/요청에 해당 영역/값이 없고 허용 항목만 남는지 검증한다.
7. OCR 같은 키 동시 호출·타임아웃·결과 저장 실패·보상 실패를 시험해 이중 호출/차감 0, 미확정 상태 보존을 단언한다. 사용하지 않은 실제 개인정보를 fixture로 만들지 않는다.
8. 빈 값/null/공백/대소문자·중복 UUID/%2C 목록·초과 파일·위장 MIME·손상 이미지·KST 경계도 포함한다. 없는 파일/DB/컴파일 실패를 의도한 실패로 세지 않는다.
9. 실패 명령·원인·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다. 기존 원문 검사 단언은 담당자와 동등 이상 행동 시험으로 전환하며 삭제/약화하지 않는다.

## 할 일 2번 — CRM·견적·계약·수주·반품
1. strict zod와 검증된 회사/지점·역할 및 RLS로 모든 참조를 재검사한다. 금액·세금·통화·유효 단가는 서버가 확정하고 bigint/decimal 정밀도를 보존한다. 날짜는 KST 헬퍼다.
2. CRM 단계 전이·확률·활동/이력·리드 전환을 원자 처리한다. 같은 리드 중복 거래처 생성 방지, 연락처 정규화 중복·활동 없는 참조·권한 밖 담당 변경을 시험한다.
3. 견적은 머리글/여러 행/합계 원자 저장, 수정 버전·리비전 원본 보존, 유효 단가·세금·통화 대조 후 한 번 수주로 전환한다. 출력 DTO도 같은 승인 버전에서 읽는다.
4. 계약 품목·기간·단가 조건·서명일·해지 action을 제공한다. 헤더 CRUD만으로 완료 금지. 서명/첨부는 C 파일 경계의 AVAILABLE·소유권 확인 뒤 file_id로 연결한다.
5. 기존 수주 생성/확정을 보강해 참조 품목·거래처·단가계약·여신·행 수량을 잠금 안에서 확인한다. 승인 없는 범용 transition/문서 confirm/cancel 우회는 C와 함께 막는다.
6. L 출하 요청은 원 수주행·잔량·통화·동일 작업키를 보존한다. 수금/실적 집계는 F 미결·수금과 대조하며 미구현 잔액을 0으로 채우지 않는다.
7. 반품은 원 출하/수주행 누적량을 잠그고 과반품을 차단한다. 승인→입고/품질 판정→정산/취소 전이는 I/Q/F의 동일 client 함수로 처리하고 한 단계 실패 시 전체 롤백한다.
8. 같은 ctx.client·회사/지점·원문 버전·멱등 키를 연계 함수에 전달한다. 트랜잭션 안에서 다른 HTTP route를 호출하거나 별도 연결로 재고/전표를 쓰지 않는다. 외부 전송은 커밋된 작업/outbox로 분리한다.

## 할 일 3번 — 명함 OCR 재구현(필수)
1. POST /api/v2/crm/ocr/business-card와 GET /[id]를 defineRoute 인증 경계로 구현한다. 원문 파일은 C 파일 서비스의 AVAILABLE·소유 회사/지점·용도와 매직 바이트/크기/디코딩 한도를 검증한다. 임의 외부 URL은 받지 않는다.
2. 요청 계약은 file_id,사용자가 선택한 추출 항목,고지 버전/확인 증거와 멱등 키다. 처리 업체는 서버 설정으로 정하고 업체명·처리 목적·항목·보관 조건·고지 버전을 S-U/C에 제출해 실제 화면에 먼저 표시한다.
3. 사용자가 확인한 고지와 실제 처리 업체/버전을 서버에서 대조한다. 고지·권리 조회 실패 또는 업체 변경이면 전송 0이다. 일반 업무에 불필요한 추가 인증 단계를 만들지 않는다.
4. 기본 추출/송신 항목은 회사명·담당자명·업무 이메일이며 필요한 항목만 선택한다. 전화·주소·직급·메모 등 비선택 영역은 제거한다. 주민번호·계좌·카드는 선택으로도 전송할 수 없다.
5. 전송 전에 서버의 비외부 전처리 경계에서 필요한 이미지 영역만 자르고 불필요 영역을 불가역 가림·메타데이터 제거한다. 외부 AI로 먼저 읽은 뒤 가리는 순서는 금지다.
6. 전처리/민감영역 검증을 확보하지 못하면 송신 0과 복구 가능한 차단 상태다. 마스킹 사각형 좌표를 클라이언트가 보냈다는 이유로 원본 이미지를 허용하지 않는다. 새로운 OCR 의존성이 필요하면 사유/소유권 계약을 먼저 보강한다.
7. 모든 업체 호출은 src/server/outbound의 safeFetch 한 함수만 통과한다. SDK 내부 fetch·fetchWithTimeout·fetchWithRetry·개별 fetch 우회 금지. C에 이미지 안전 정책·허용 키·호스트/리다이렉트/타임아웃 지원을 제출하고 C 반영 후 소비한다.
8. 원문 base64/image/form-data를 정규식 마스킹에 맡기지 않는다. 검증된 최소 이미지 외 원본·원문 텍스트는 보내지 않고 allowedKeys로 중첩 payload 전체를 무제한 통과시키지 않는다.
9. PG 작업 예약과 B 토큰 예약은 동일 트랜잭션, 외부 송신은 커밋 뒤 lease/동일 업체 작업키, 결과·사용량 확정은 후속 트랜잭션이다. 시간 초과의 성공 여부 불명은 재조회로 풀며 새 키로 무작정 다시 보내지 않는다.
10. 업체 멱등/결과 재조회가 없으면 불명 상태는 자동 재전송 금지다. 보상 실패 시 환불 완료로 말하지 않고 재처리 대기로 남긴다. CRM 저장은 사람이 검토한 별도 명시 action이며 추출만으로 거래처를 만들지 않는다.
11. 업체 키는 서버 환경변수로만 읽는다. 전체 OCR 원문·원본 파일명·연락처·토큰·암호문·해시는 로그/오류/REPORT/URL/감사에 금지다. 감사는 작업 UUID·업체·항목 키·결과 코드·시각만 남긴다.
12. 결과는 선택한 허용 필드와 작업 상태만 소유자에게 반환하고 raw OCR/모델 응답은 노출하지 않는다. 오류 보고는 sendDefaultPii=false, 본문·쿠키·인증 헤더 제거를 사용한다.

## 인계와 완료 판정
export/스키마/DTO/자원명과 옛 OCR 소비자를 rg -n으로 src apps scripts tests packages 전수 추적한다. 관리자 registry·기존 시험·partners-recruiting 등 소유 밖 소비자 변경은 인계한다.
S-U에는 endpoint·정확한 허용 열·입력·버전·멱등/오류/복구·업체 고지·w4.s 키/4개 번역을 제출한다. UI/locale는 수정하지 않는다. 옛 OCR 삭제는 S-R의 마지막 소비자 전환 후다.
verify는 구현 레인 루트 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 무거운 PG/빌드는 전체 레인 합계 동시 2개 이하다. 필수 PG 미실행/SKIP은 차단이다.
npm.cmd audit --omit=dev --json 시작/종료 결과와 raw exit code를 비교해 기록한다. moderate 13·high 0·critical 0 또는 더 낮은 시작값보다 증가/조회 실패면 실패이며 audit-guard와 harness 통과도 필요하다.
마지막 audit의 기존 취약점 비영 exit와 비교 판정은 구분한다. 기준선·예외 목록을 늘리거나 필수 게이트를 생략하지 않는다.
REPORT에 변경 파일·명령/exit code·Test Files/Tests/skip·HTTP/PG 전후·호출부·상태표·C/I/B/L/Q/F 인계·OCR 송신 0/최소화 증거·원문 보존을 남긴다. 개인정보 값은 쓰지 않는다.
S 서버 부분 통과는 UI 8개 연결·옛 route 30개 삭제 완료가 아니다. 명함 OCR을 빼거나 미합류를 목 성공으로 채우면 S 전체 완료 불가다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3 순차 완료와 각 회차 두 검증기 통과 증거가 모두 있어야 최종 승인한다.

## 2차 (attempt 2) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 구현은 커밋돼 있다.
클로드 검증(Postgres 기동 확인): PG 전체에서 기존 시험 실패 — tests/pg/precision.test.ts(1건, 기대 201 인데 400 — 새 검증이 정상 정밀도 입력을 거부하는지).
1. 실패마다 원인을 판정한다: 1차 변경이 기존 정상 입력·흐름을 깨뜨린 회귀면 **코드를 고친다**. 계약이 의도한 새 동작(더 엄격한 검증 등)이고 기존 시험이 옛 동작을 기대한 것이면, 새 동작을 같은 강도로 단언하도록 시험을 바꾸고 이유를 적는다. 판단이 애매하면 코드를 고치는 쪽(기존 동작 유지).
2. 단언 삭제·완화·skip 금지. 바꾼 시험은 파일:줄 전후와 판정 근거를 REPORT 표로.
3. tsc·src/server·PG 전체를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 에.
