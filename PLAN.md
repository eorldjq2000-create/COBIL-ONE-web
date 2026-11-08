---
intent: "P-S"
risk: high
bundle: "구매요청·RFQ 채택·발주를 원문 행과 단가를 잃지 않는 하나의 문서 흐름으로 고정해야 입고와 결재가 중복되지 않는다."
owns:
  - "src/server/resources/domains/sales_purchase_purchase.ts"
  - "src/server/resources/domains/sales_purchase_purchase_orders.ts"
  - "src/server/documents/domains/sample.ts"
  - "src/server/documents/domains/purchase-requisition.ts"
  - "src/app/api/v2/purchasing/requisitions/from-shortage/route.ts"
  - "src/app/api/v2/purchasing/requisitions/[id]/submit/route.ts"
  - "src/app/api/v2/purchasing/rfqs/route.ts"
  - "src/app/api/v2/purchasing/rfqs/[id]/quotes/route.ts"
  - "src/app/api/v2/purchasing/rfqs/[id]/award/route.ts"
  - "src/app/api/v2/purchasing/orders/[id]/submit/route.ts"
  - "src/app/api/v2/purchasing/orders/[id]/cancel/route.ts"
  - "src/app/api/v2/purchasing/matches/route.ts"
  - "src/server/purchasing/requisition.ts"
  - "src/server/purchasing/shortage.ts"
  - "src/server/purchasing/rfq.ts"
  - "src/server/purchasing/award.ts"
  - "src/server/purchasing/order.ts"
  - "src/server/purchasing/approval.ts"
  - "src/server/purchasing/match.ts"
  - "src/server/purchasing/pricing.ts"
  - "src/server/purchasing/schema.ts"
  - "src/server/purchasing/types.ts"
  - "tests/pg/w4_p_http.test.ts"
  - "tests/pg/w4_p_atomicity.test.ts"
  - "tests/pg/w4_p_rfq.test.ts"
  - "tests/pg/w4_p_approval.test.ts"
  - "tests/pg/w4_p_matching.test.ts"
  - "tests/pg/w4_p_scope.test.ts"
  - "tests/pg/fixtures/w4_p_api.ts"
  - "tests/pg/fixtures/w4_p_db.ts"
  - "REPORT_W4_P-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int ls-files src/server/resources/domains/sales_purchase_purchase.ts src/server/resources/domains/sales_purchase_purchase_orders.ts src/server/documents/domains/sample.ts 및 rg -n -e 'purchase-orders' -e 'lineSchema' src/server/documents/domains/sample.ts 실행으로 기존 purchase-orders 문서를 확인했다. Get-Content로 두 자원 정의와 sample.ts 및 documents/confirm.ts를 읽어 요청·발주행의 읽기 전용, 입고 정의 동거와 공통 확정의 합계 검사를 확인했다. documents/domains/purchase-requisition.ts, purchasing 아래 모듈과 route, w4_p 시험과 fixture, REPORT는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_p_ && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr3_2 pgr4_0 pgr8_r1_sales_purchase pgr7_approval_generic && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness && npm.cmd audit --omit=dev --json"
attempt: 1
open:
  - "C가 구매요청 문서 등록·RFQ 행 정의/SQL·RLS/권한·범용 confirm/transition/cancel 우회 차단을 직렬 반영해야 한다. REPORT에 SQL·정의를 제출하고 공유 파일은 소유하지 않는다."
  - "sales_purchase_purchase_orders.ts에는 I 입고 정의도 있다. 파일 편집은 P만 하고 I 요구 정의를 접수한다. 입고/수불 실행은 I, 최종 결재는 A, 송장/전표는 F가 맡는다."
  - "실제 PG/인증 환경, I/A/F 업무 함수 합류 및 partners-recruiting 외부 소비자는 미확인이다. 부족재고 PR·결재·3자 대사 미합류는 부분/차단이다."
---

## 실행 범위와 고정 규칙
구매요청·RFQ·발주 서버 계약 초안이다. 현재는 초안 작성만 하며 아래 verify·HTTP·PG는 후속 구현 명령이다.
조사 기준은 위 HEAD이고 구현은 별도 레인 루트에서만 한다. 포그라운드로만 실행하며 하위 에이전트 금지다.
커밋·push·배포·미리보기 배포 금지. UTF-8 BOM 없이 쓰고 파일당 200줄 이하로 나눈다.
단언 삭제·압축·완화 금지, 기준선·예외 목록 완화 금지. 설계 문서 읽지 마라. 필요한 사실은 이 본문에 직접 적었다.
A:/lanes/_K_RULES.md 및 저장소 AGENTS.md·.agents/AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 화면 레인용 서버 수정 금지에서 이번 지시로 허용하는 범위는 위 owns뿐이다. 공용 v2·UI·공유 파일은 읽기 전용이다.
owns 밖 파일 추가·수정·삭제 금지. 추가 분리는 계약 소유권 재고정 후 진행한다. 시작·종료 git status --short와 git diff --name-only를 보고한다.
기존 slotManifest.generated.ts 변경 보존. 새 의존성·Firebase 호환/이중 원장·옛 API 폴백·가짜 UUID/수량·입력 조용히 버리기 금지.
DB 구현 전에 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md와 C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md를 읽는다.
Supabase Auth/Storage/RLS 연계 시 C:/Users/cs376/.agents/skills/supabase/SKILL.md도 읽는다. 표준 Postgres·단일 RLS를 유지하며 전용 기능은 REPORT에 명시한다.

## 필요한 사실과 소유 경계
- src/server/documents/domains/sample.ts는 이미 purchase-orders 문서다. editableStatus DRAFT, confirmTo ISSUED, purchase_order_line과 공급/세액 합계 정의를 재사용한다.
- 공용 /api/v2/d/[doc]와 /[id]/confirm은 C 소유다. 현재 공용 confirm은 행 수·합계 대조 후 상태를 바꾸므로 구매 결재/여신 등의 업무 선행 검사를 별도로 합류해야 한다.
- purchase-requisition-lines·purchase-order-lines·purchase-matches는 범용 읽기 전용이다. 문서/action 내부만 쓰며 readOnly를 풀지 않는다.
- request-for-quotes/supplier-quotes의 현재 정의는 헤더 중심이다. 공급사 견적 품목·수량·단가·세금/통화 비교를 지원한다는 증거가 없으므로 필요한 행 정의/SQL을 C에 제출한다.
- purchase-recommendation-queues는 P 소유다. I는 item_id·창고·부족 수량·기준 시각/버전을 보존해 인계하고 P가 재검증·문서 생성한다.
- goods-receipts/lines도 sales_purchase_purchase_orders.ts에 함께 있다. 파일은 P만 수정하고 I가 요청한 입고 열·부모 확정 잠금·전이 제한을 반영한다. 실제 입고/재고 쓰기는 I만 담당한다.
- price-lists/price-rules·마스터/연락처 정의는 I 소유다. P는 읽어 사용하고 필요한 열/검증 변경을 I에 제출한다.
- C 단독: db/migrations, 자원/문서/target registry·types·공통 sql/redact·도메인 aggregator/common·공용 route·locale·메뉴·래칫·outbound.
- REPORT C 제출 절에 SQL 초안·제약/인덱스/RLS·권한·등록 정의·공용 confirm/action hook과 실패 입력을 직접 적는다. 공유 파일·마이그레이션 번호를 소유하지 않는다.
- 새 purchasing 경로와 purchase-requisition 문서는 제안이다. C 등록과 정확한 입력/허용 DTO/상태표 합류 뒤 U에 인계한다. sample.ts를 이름만 보고 삭제/개명하지 않는다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. 첫 명령은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_p_http.test.ts 이다. 실패 시험을 먼저 작성하고 실제 v2 route/defineRoute와 실제 PG로 확인한다.
2. 구매요청 머리글+2행 원자 저장에서 두 번째 행 실패 시 머리글·행·추천 상태·감사·신호 DML 0, 정상 시 요청 수량/단가/기한 보존을 재조회한다.
3. 부족재고 동일 키 재전송·동시 PR 생성은 한 건, 같은 키 다른 본문은 409다. 타사·과거 버전·품목/단위 불일치 추천은 PG 불변이다.
4. RFQ 품목이 다른 견적·마감 후 견적·낙찰 동시 요청·발주행 중간 실패를 시험해 채택/발주가 한 번이거나 전부 롤백되는지 단언한다.
5. 결재 전 범용 /d confirm·/r transition·직접 status PATCH·cancel 우회는 거부한다. 최종 승인 실패/회수 후 발주 발행 0을 실제 PG로 확인한다.
6. 다른 회사/지점의 공급사·창고·요청행·입고행·송장행, 만료 역할/점검 계정, 조회 실패/timeout은 실패로 닫는다. 3자 대사 오류 때 매입/대사 부분 상태 0을 확인한다.
7. 빈 값/null/공백/대소문자·중복/%2C·쉼표 UUID, 0/음수/정밀도 초과·통화 불일치·KST 경계/잘못된 날짜를 포함한다.
8. 컴파일/없는 파일/PG 접속 실패는 의도한 실패 재현이 아니다. 실패 명령·원인·exit code·Test Files/Tests 원문을 REPORT 첫 절에 남긴다.

## 할 일 2번 — 구매요청·RFQ·채택
1. strict zod로 모든 입력을 검증하고 활성 회사/허용 지점·역할을 서버와 RLS에서 다시 확인한다. HQ·ALL·company_code를 UUID로 추측하지 않는다. 날짜는 KST 헬퍼다.
2. 구매요청 문서 정의는 헤더+행 원자 저장, DRAFT 편집/행 교체·삭제, 제출 때 품목·수량·요청일/필요일·부서·필수 첨부·원문 버전을 검증한다. 입력 지원 열이 없으면 성공으로 버리지 않는다.
3. 부족재고 PR은 I의 최신 잔액/예약·진행 구매량과 기준 버전을 잠금 안에서 재검증해 근거와 연결을 남긴다. 추천 상태와 PR 생성은 같은 트랜잭션이며 수량을 1로 바꾸지 않는다.
4. RFQ는 요청행과 공급사별 대상·마감/취소 상태·통화를 고정한다. 견적 행에 원 요청행·품목·단위·수량·단가·세금·납기를 보존하고 다른 RFQ/회사 참조를 막는다.
5. 비교는 동일 품목/단위·세금 포함 여부·환율 시점으로 서버 계산한다. C 환율 경계를 쓰고 환율 실패를 1로 바꾸지 않는다. 소수/금액 정밀도·반올림 기준을 REPORT에 고정한다.
6. 채택은 RFQ/견적/원문 버전을 잠그고 상태·유효기간·공급사·잔여 수량을 다시 검사한다. 채택 근거·발주 원문 링크·머리글/행·감사/신호를 같은 트랜잭션으로 기록한다.
7. 같은 키와 원문 버전 반복은 같은 결과, 다른 키의 중복 채택도 유일성 제약/잠금으로 차단한다. 부분 채택이 필요한 행은 채택 누적량과 잔량을 명시해 초과 발주를 막는다.

## 할 일 3번 — 발주·결재·입고·대사
1. purchase-orders 문서와 sample.ts를 재사용한다. 공급사 유효성·단가/세금/통화·창고·행 합계를 서버 대조하며 머리글과 행을 별도 HTTP 저장으로 나누지 않는다.
2. orders/[id]/submit은 원문을 잠그고 A submit 경계로 결재를 요청한다. 동일 client·회사/지점·문서 UUID/버전·서버 계산 금액·멱등 키를 전달하고 요청 원문을 동결한다.
3. purchasing/approval.ts는 A의 최종 승인 증거와 동일 PG client를 받아 발주 발행을 수행하는 P 전용 함수다. 클라이언트의 approval_instance_id/status만으로 발행하지 않는다.
4. C에 공용 문서 confirm 전 검사 hook·범용 transition/cancel 우회 차단을 제출한다. 결재 대상 DRAFT를 /d confirm으로 바로 ISSUED로 만들 수 있으면 실패다.
5. 승인 시점에 공급사/단가/권한/문서 버전을 재검사한다. 반려·회수는 발행/수불 0이며 원문 수정은 이전 승인 증거를 재사용하지 못한다. 이미 입고된 발주는 무조건 취소하지 않는다.
6. I에 발주행·미입고 잔량·공급사·통화·창고/납기와 원문 버전을 전달한다. I가 입고 확정 트랜잭션에서 누적 수령량/발주 상태를 검증·반영하며 P가 재고를 별도로 증가시키지 않는다.
7. 3자 대사는 발주행·I 입고행·F 송장행의 회사/품목/통화·수량·금액 허용 차이를 확인한다. 부분 입고/중복 송장·과다 대사·취소 입고를 잠금으로 검사한다.
8. match.ts만 구매 대사 결과를 쓰고 F의 전표/미결 함수는 동일 client로 호출한다. 대사 실패 시 전표만 남기지 않는다. F 미합류는 대사 완료로 표시하지 않는다.
9. 입고 자원 변경 요청은 I가 P에 제출하고 P가 정의만 반영한다. Q 검수/LOT/용량·수불 구현을 이 파일 소유권을 이유로 가져오지 않는다.
10. 모든 금액/재고/전표 쓰기는 멱등 키와 하나의 PG 트랜잭션·감사·신호다. 연결 함수의 별도 pool/HTTP·커밋 뒤 보정 쓰기 금지, 외부 호출은 커밋된 outbox 작업으로 분리한다.

## 보안·호출부·인계
1. 조회·권한·결재·환율·파일 확인 실패를 기본 허용/0/1로 처리하지 않는다. 만료 권리·탈퇴/점검 계정·다른 회사 헤더·권한 밖 지점을 HTTP와 RLS 양쪽에서 시험한다.
2. 응답은 실제 listColumns와 허용 상세 DTO·redactRow만 사용한다. 견적 공급사 연락처·계좌·송장 개인정보를 비교 응답/CSV/오류/URL로 흘리지 않는다.
3. 서버 키는 환경변수로만, 개인정보·암호문·해시·토큰·서명 URL 값은 로그/감사/REPORT에 금지다. 외부 메일/AI 등은 src/server/outbound 공용 함수만 사용한다.
4. 공용 송신의 허용 호스트·개인정보 최소화·송신 감사가 선행돼야 하며 개별 fetch 금지다. 오류 보고는 sendDefaultPii=false와 본문/쿠키/인증 헤더 제거를 따른다.
5. 자원/문서 export·DTO·필드 소비자를 rg -n으로 src apps scripts tests packages 전수 추적한다. 소유 밖 호출부의 공개 모양을 깨거나 기존 시험 단언을 약화하지 않는다. 외부 저장소 미확인은 따로 남긴다.
6. P-U에는 정확한 endpoint·입력/허용 열·버전·멱등·상태/오류/복구·w4.p 번역 키와 4개 언어 값을 제출한다. UI·locale 수정은 하지 않는다.

## 완료 판정 명령과 보고
verify는 구현 레인 루트 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 무거운 PG/빌드는 전체 레인 합계 동시 2개 이하다.
공유 시험 설정/fixture는 읽기 전용으로 사용하고 소유한 w4_p fixture만 만든다. 필수 PG/인증 부재와 SKIP은 성공이 아니다.
npm.cmd audit --omit=dev --json을 시작/종료 실행해 raw exit와 수량을 비교한다. moderate 13·high 0·critical 0 또는 더 낮은 시작값보다 증가/조회 실패면 실패다.
마지막 audit의 기존 취약점 비영 exit와 비교 판정은 구분한다. audit-guard·harness를 생략하거나 예외/기준선을 늘리지 않는다.
REPORT에 변경 파일·명령/exit code·Test Files/Tests/skip·HTTP/PG 전후·호출부·상태표·C 등록 SQL/정의·I/A/F 인계와 실패 보존을 기록한다.
구매요청→RFQ→채택→결재→발주→입고→3자 대사 중 미합류는 부분/차단이다. 서버 부분 통과는 UI 2개 연결·옛 route 10개 삭제 완료가 아니다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3 순차 완료와 각 회차 두 검증기 통과 증거가 모두 있어야 최종 승인한다.
