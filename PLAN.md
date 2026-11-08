---
intent: "I-S"
risk: high
bundle: "마스터와 입고·수불·실사·평가의 원자적 변경을 함께 고정해야 다른 업무가 같은 재고를 중복 반영하지 않는다."
owns:
  - "src/server/resources/domains/master.ts"
  - "src/server/resources/domains/master2_item.ts"
  - "src/server/resources/domains/master2_party.ts"
  - "src/server/resources/domains/inventory_logistics_stock.ts"
  - "src/server/resources/domains/inventory_logistics_ledger.ts"
  - "src/server/engines/valuation/calc.ts"
  - "src/server/engines/valuation/calcBatch.ts"
  - "src/server/engines/valuation/persist.ts"
  - "src/server/engines/valuation/prepare.ts"
  - "src/server/engines/valuation/read.ts"
  - "src/server/engines/valuation/run.ts"
  - "src/server/engines/valuation/schema.ts"
  - "src/server/engines/valuation/__tests__/batch.test.ts"
  - "src/server/engines/valuation/__tests__/calc.test.ts"
  - "src/server/engines/valuation/__tests__/legacy.test.ts"
  - "src/server/engines/valuation/__tests__/parity-full.test.ts"
  - "src/server/engines/valuation/__tests__/parity.test.ts"
  - "src/app/api/v2/stock-receipts/route.ts"
  - "src/app/api/v2/engines/valuation/route.ts"
  - "src/app/api/v2/engines/valuation/[id]/route.ts"
  - "src/app/api/v2/engines/valuation/run/route.ts"
  - "src/app/api/v2/inventory/movements/route.ts"
  - "src/app/api/v2/inventory/counts/[id]/lines/route.ts"
  - "src/app/api/v2/inventory/counts/[id]/submit/route.ts"
  - "src/app/api/v2/inventory/counts/[id]/post/route.ts"
  - "src/app/api/v2/inventory/master-actions/route.ts"
  - "src/app/api/v2/inventory/summary/route.ts"
  - "src/server/inventory/receipt.ts"
  - "src/server/inventory/movement.ts"
  - "src/server/inventory/posting.ts"
  - "src/server/inventory/count.ts"
  - "src/server/inventory/approval.ts"
  - "src/server/inventory/masterActions.ts"
  - "src/server/inventory/summary.ts"
  - "src/server/inventory/schema.ts"
  - "src/server/inventory/types.ts"
  - "src/server/import/targets/stock-movement.ts"
  - "tests/pg/w4_i_http.test.ts"
  - "tests/pg/w4_i_atomicity.test.ts"
  - "tests/pg/w4_i_scope.test.ts"
  - "tests/pg/w4_i_inventory.test.ts"
  - "tests/pg/w4_i_import.test.ts"
  - "tests/pg/fixtures/w4_i_api.ts"
  - "tests/pg/fixtures/w4_i_db.ts"
  - "REPORT_W4_I-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int rev-parse HEAD 및 git -C A:/lanes/pgr2int ls-files src/server/engines/approval src/server/engines/valuation src/server/documents src/app/api/v2/stock-receipts src/app/api/v2/sales-orders src/app/api/v2/engines/approval src/app/api/v2/engines/valuation 실행으로 기존 엔진과 route 목록을 확인했다. git -C A:/lanes/pgr2int ls-files src/server/resources/domains/master.ts src/server/resources/domains/master2_item.ts src/server/resources/domains/master2_party.ts src/server/resources/domains/inventory_logistics_stock.ts src/server/resources/domains/inventory_logistics_ledger.ts 및 rg -n -e 'stock_movement' -e 'to_location_id' src/app/api/v2/stock-receipts/route.ts 실행으로 정의와 직접 수불 INSERT를 확인했다. Get-Content로 실제 본문도 읽었다. inventory 아래 모듈과 route, stock-movement target, w4_i 시험과 fixture, REPORT는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/engines/valuation && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_i_ && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr3_0 pgr3_3 pgr5_valuation stock_lot && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness && npm.cmd audit --omit=dev --json"
attempt: 2
prior_failure:
  - "1차가 기존 PG 시험 6건(e2e.test.ts 5, pgr2c_sales_order_limit.test.ts 1)을 깨뜨렸다 — 회귀인지 의도된 동작인지 판정 없이 끝냄."
open:
  - "C가 SQL·RLS·권한·자원/문서/import 등록과 범용 경로 우회 차단을 직렬 반영해야 한다. 제출 위치는 REPORT의 C 제출 절이며 공유 파일은 소유하지 않는다."
  - "입고 자원 정의는 P-S의 sales_purchase_purchase_orders.ts에 있다. I가 변경 정의를 P에 제출하고 P가 단독 반영한다. 실사 CFO 2차 승인은 A-S, 부족재고 PR 생성은 P-S와 합류해야 한다."
  - "실제 PG·인증 환경, 외부 저장소 partners-recruiting 소비자와 L/Q/F 완료 함수는 미확인이다. 누락 시 해당 관통 흐름은 차단이며 I 전체 완료가 아니다."
---

## 실행 범위와 고정 규칙
마스터·재고·입고/실사 서버 계약 초안이다. 조사 기준은 위 HEAD이며 후속 구현은 별도 레인에서만 한다.
현재 작업은 이 초안 작성뿐이다. 아래 verify·HTTP·PG 시험은 후속 구현 명령이며 이번에 실행한 증거가 아니다.
포그라운드로만 실행한다. 하위 에이전트 금지. 커밋·push 금지. 배포·미리보기 배포 금지.
UTF-8 BOM 없이 쓰고 파일당 200줄 이하로 분리한다. 단언 삭제·압축·완화 금지, 기준선·예외 목록 완화 금지.
설계 문서 읽지 마라. 필요한 사실과 인계 조건은 이 본문에 직접 적었다.
A:/lanes/_K_RULES.md 및 저장소 AGENTS.md·.agents/AGENTS.md·.agents/rules/common-security.md §12를 따른다.
_K_RULES의 화면 레인용 서버 수정 금지에서 이번 지시로 허용하는 범위는 위 owns의 서버 구현뿐이다. 공용 v2·UI는 읽기 전용이다.
owns 밖 파일 추가·수정·삭제 금지. 필요 분리는 계약 소유권 재고정 후 진행하며 공유 파일을 임의로 가져오지 않는다.
시작·종료 git status --short와 git diff --name-only를 기록하고 기존 slotManifest.generated.ts 변경을 보존한다.
새 의존성·Firebase 호환 쓰기·이중 원장·옛 API 폴백·가짜 UUID·기본 수량으로 누락 덮기 금지.
DB 구현 전에 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md와 C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md를 읽는다.
Supabase Auth/Storage/RLS 연계 시 C:/Users/cs376/.agents/skills/supabase/SKILL.md도 읽는다. 표준 Postgres·단일 RLS를 유지하고 전용 기능은 REPORT에 명시한다.

## 필요한 사실과 소유 경계
- 현재 POST /api/v2/stock-receipts는 item_id,to_location_id,quantity,unit_price,movement_date를 받아 stock_movement를 POSTED로 기록한다. goods_receipt/행/LOT 검수 확정을 제공한다는 증거가 아니다.
- stock-movements·stock-balances·inventory-count-lines·valuation layers는 범용 읽기 전용이다. readOnly를 풀어 쓰기 경로로 쓰지 않는다.
- 품목은 sku,name,base_uom_id,safety_stock_qty,tracking_type, 거래처는 party_code,legal_name,trade_name 등 실제 정의를 따른다. 허구의 p.name·합계 0을 만들지 않는다.
- price-lists/price-rules는 master2_item.ts에 있다. 정의 수정은 I만 하고 S/P는 요청 목록과 실패 시험을 I에 제출한다.
- goods-receipts/lines와 purchase-recommendation-queues는 P 소유 파일에 있다. I는 정의 파일을 고치지 않고 필요한 열·전이 제한을 P에 제출한다.
- C 단독: db/migrations, resources index/registry/redact/sql/types, 도메인 aggregator·공통 fields/zod, documents 공통 엔진/registry, import registry, locale·메뉴·래칫 기준선.
- SQL 초안·제약·인덱스·RLS·권한·등록 정의·실패 입력은 REPORT의 C 제출 절에 본문으로 제출한다. 마이그레이션 번호와 공유 파일을 소유하지 않는다.
- POST /api/v2/inventory 아래 새 경로는 제안이다. 기존 stock-receipts/valuation을 재사용하고 기능별 요청·응답 스키마와 상태표를 REPORT에 고정한 뒤 U에 전달한다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. 첫 명령은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_i_http.test.ts 이다. 시험을 먼저 작성해 기존 결함을 재현한다.
2. 실제 v2 route/defineRoute와 실제 PG로 발주 2행 입고를 호출한다. 두 번째 행 LOT/용량 검증 실패 때 입고·행·수불·잔액·평가·감사·신호 DML 0을 재조회한다.
3. 정상 검수 후 같은 키 재전송·동시 요청은 입고/수불 한 벌, 잔액 한 번 증가, 같은 결과다. 같은 키 다른 본문은 409이며 추가 DML 0이다.
4. 실사 행 저장→상신→CFO 2차 승인 전 조정 거부→승인 후 한 번 반영을 HTTP+PG로 시험한다. A 함수 미합류를 목 성공으로 대체하지 않는다.
5. 다른 회사/지점의 품목·위치·발주행·LOT·시리얼 섞기, 권한/조회 실패, row_version 충돌을 거부하고 PG 불변을 단언한다.
6. 빈 값/null/공백/중복·대소문자 UUID/%2C·쉼표 목록, 0/음수/비유한·정밀도 초과 수량, KST 자정·유효하지 않은 날짜를 시험한다.
7. 컴파일 오류·없는 파일·DB 접속 실패를 의도한 실패 시험으로 세지 않는다. 실패 원인·명령·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다.

## 할 일 2번 — 마스터·입고·수불·실사
1. 입력은 strict zod, 날짜는 KST 헬퍼다. 회사 UUID는 검증된 활성 소속, 지점은 허용 UUID만 사용하며 company_code·HQ·ALL을 UUID 자리에 받지 않는다.
2. 단위/포장 환산은 차원·분모 0·정밀도·유효기간을 검증한다. 사용 중 품목/거래처·바코드·위치 비활성화/연결 정책과 창고 일괄 편집의 부분 실패 처리를 고정한다.
3. 입고는 발주행 소속·미입고 잔량·검수 수량 합·Q 보류·LOT 필수·시리얼 수량 일치/중복·위치 용량을 잠금 안에서 재검사한다. 반려 물량은 가용재고로 잡지 않는다.
4. 입고 머리글/행·LOT/시리얼·수불·잔액 트리거·발주 수령 상태·감사·신호를 같은 PG 트랜잭션으로 확정한다. P가 정의를 소유해도 입고 업무 쓰기는 I 한 곳이다.
5. movement/posting은 검증된 ctx.client를 받는 단일 재고 쓰기 경계다. 이동은 출발·도착을 정해진 순서로 잠그고 둘 중 하나 실패 시 전체 롤백한다. 출고·조정의 음수재고/취소 역수불 정책을 고정한다.
6. L 출하·S 반품·Q 보류 해제는 같은 posting 경계를 소비한다. 별도 연결·중첩 HTTP 호출·커밋 뒤 원장 갱신 금지. 허용 source_type/원문 소속을 서버에서 확인한다.
7. 실사 행은 DRAFT에서만 전용 경로로 저장한다. 상신 때 기준 잔액·차이·원문 버전을 고정하고 수정/회수는 승인 증거를 무효화한다. 같은 원문에 승인 없이 재상신/재게시하지 못한다.
8. inventory/approval.ts는 A가 전달한 동일 트랜잭션과 검증된 최종 승인 증거를 받아 조정한다. CFO 역할·2차 승인 분리·기안자 자기 승인 금지를 서버와 RLS에서 확인한다.
9. 기존 valuation 계산/기간 잠금/재실행 경계를 재사용한다. 보정은 원본 덮어쓰기 대신 정정행이며 수불과 평가 중 부분 성공을 허용하지 않는다. F 소비 DTO의 금액 정밀도를 보존한다.
10. summary는 창고/위치 합계·부족재고·용량·알림·시리얼 이력/출하·보증 조회에 필요한 허용 DTO만 제공한다. 비용/보증 연계가 없으면 허구 열로 완료하지 않는다.

## 할 일 3번 — 인계·보안·가져오기
1. I→P 부족재고 인계는 item_id,warehouse_id,검증된 부족 수량,기준 시각/버전,동일 작업키를 보존한다. P가 최신 재고를 다시 검증해 PR을 만들며 I가 P 행을 직접 생성하지 않는다.
2. stock-movement target만 제출하고 C가 import registry에 등록한다. 바코드/엑셀 가져오기는 원문 품목·수량·출발/도착을 보존하며 행 오류·재실행·오프라인 동일 키에 중복 수불 0이다.
3. 오프라인 큐와 파일 업로드는 X/C 경계를 사용한다. 인증·권한·승인·참조 조회 오류 때 실패로 닫고 원문/키를 보존한다. 조회 실패를 재고 0으로 바꾸지 않는다.
4. 모든 route는 defineRoute의 인증→begin_request→권한→DML+감사+신호를 따른다. 시스템/점검 계정도 범위 검사하며 RLS와 서버 인가를 모두 시험한다.
5. 범용 PATCH/transition/cancel이나 import로 검수·실사 승인·수불 검사를 우회하지 못하게 한다. C/P 담당 파일 변경이 필요하면 실패 시험과 제한 정의를 제출하고 합류 전 보류한다.
6. 응답은 허용 열·redactRow만 사용한다. 서버 키는 환경변수로만, 개인정보·암호문·해시·토큰·원본 파일·서명 URL은 로그/오류/REPORT에 쓰지 않는다.
7. 외부 호출은 src/server/outbound 공용 함수만 사용한다. 허용 호스트·개인정보 최소화·송신 감사가 실패하면 전송하지 않는다. 오류 보고는 sendDefaultPii=false와 본문/쿠키/인증 헤더 제거다.
8. export/스키마/DTO/자원명 소비자를 rg -n으로 src apps scripts tests packages 전수 추적한다. partners-recruiting 등 외부 경로 미확인은 따로 적고 소유 밖 시험을 약화하지 않는다.
9. I-U에는 정확한 endpoint·입력/허용 응답 열·버전·멱등 키·오류/복구·w4.i 번역 키와 4개 언어 값을 제출한다. locale와 UI 수정은 C/I-U만 한다.

## 완료 판정 명령과 보고
verify는 구현 레인 루트의 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 무거운 PG/빌드는 전체 레인 합계 동시 2개 이하다.
시험 설정·공유 fixture는 읽기 전용으로 재사용한다. 운영 데이터가 아닌 전용 PG fixture로 확인하며 필수 PG 부재를 SKIP 성공으로 돌리지 않는다.
npm.cmd audit --omit=dev --json을 시작에도 실행한다. 종료 raw exit code와 수량 비교를 구분하고 moderate 13·high 0·critical 0 또는 더 낮은 시작값보다 증가/조회 실패면 실패다.
verify 마지막 audit가 기존 취약점 때문에 비영이어도 비교 결과를 따로 적는다. 하네스·보안 게이트 통과를 생략하거나 기준선을 올리지 않는다.
Firebase 래칫의 전체 시작/종료 수치와 I owns의 실제 제거 집합을 따로 기록한다. S 단계 통과는 UI 9개 연결·옛 route 43개 삭제 완료를 뜻하지 않는다.
REPORT에 변경 파일·실행 명령/exit code·Test Files/Tests/skip·HTTP 응답과 PG 전후·호출부 표·상태표·C/P/A 제출 SQL/정의·미확인 경계를 기록한다.
행 실패·동시 요청·실사 승인·부족재고 PR·평가 재조회가 실제 PG에서 확인되어야 해당 서버 흐름 통과다. 미합류/미실행은 부분/차단으로 보고한다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3을 순차 완료하고 각 회차 두 검증기 통과 증거가 모두 있어야 최종 승인한다.

## 2차 (attempt 2) — 이 절만 하면 된다
설계 문서는 읽지 마라. 1차 구현은 커밋돼 있다.
클로드 검증(Postgres 기동 확인): PG 전체에서 기존 시험 실패 — tests/pg/e2e.test.ts(5건, 예: 기대 10.000000 인데 undefined, 기대 409 인데 201) 와 tests/pg/pgr2c_sales_order_limit.test.ts(1건, 기대 201 인데 409).
1. 실패마다 원인을 판정한다: 1차 변경이 기존 정상 입력·흐름을 깨뜨린 회귀면 **코드를 고친다**. 계약이 의도한 새 동작(더 엄격한 검증 등)이고 기존 시험이 옛 동작을 기대한 것이면, 새 동작을 같은 강도로 단언하도록 시험을 바꾸고 이유를 적는다. 판단이 애매하면 코드를 고치는 쪽(기존 동작 유지).
2. 단언 삭제·완화·skip 금지. 바꾼 시험은 파일:줄 전후와 판정 근거를 REPORT 표로.
3. tsc·src/server·PG 전체를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 에.
