---
intent: "W4 실물·장부 L-S — 출하·물류·기사의 v2 서버·상태 전이·HTTP/PG 수용 계약을 고정한다."
risk: high
bundle: "출하지시·LOT 수불·배차·기사 완료와 매출전표의 원자 경계를 함께 고정해야 부분 출고와 재시도 중복을 막을 수 있다."
owns:
  - "tests/pg/pgr3_3_flow_logistics.test.ts"
  - "tests/pg/fixtures/pgr3_3_flow.ts"
  - "tests/pg/w4_l_*.test.ts"
  - "src/server/resources/domains/inventory_logistics_logistics.ts"
  - "src/server/resources/domains/inventory_logistics_parcel.ts"
  - "src/app/api/v2/shipments/route.ts"
  - "src/server/logistics/w4/schema.ts"
  - "src/server/logistics/w4/picking.ts"
  - "src/server/logistics/w4/shipment.ts"
  - "src/server/logistics/w4/reservation.ts"
  - "src/server/logistics/w4/dispatch.ts"
  - "src/server/logistics/w4/driverToken.ts"
  - "src/server/logistics/w4/driverAction.ts"
  - "src/server/logistics/w4/parcel.ts"
  - "src/server/logistics/w4/freight.ts"
  - "src/server/logistics/w4/logistics.test.ts"
  - "src/app/api/v2/shipments/picking/route.ts"
  - "src/app/api/v2/shipments/[id]/instruct/route.ts"
  - "src/app/api/v2/shipments/[id]/confirm/route.ts"
  - "src/app/api/v2/shipments/[id]/cancel/route.ts"
  - "src/app/api/v2/logistics/dispatch/route.ts"
  - "src/app/api/v2/logistics/dispatch/[id]/release/route.ts"
  - "src/app/api/v2/logistics/driver/[token]/route.ts"
  - "src/app/api/v2/logistics/driver/[token]/complete/route.ts"
  - "src/app/api/v2/logistics/parcel/route.ts"
  - "src/app/api/v2/logistics/parcel/[id]/retry/route.ts"
  - "src/app/api/v2/logistics/freight/[id]/close/route.ts"
  - "src/app/api/v2/logistics/overview/route.ts"
  - "tests/pg/fixtures/w4_l_env.ts"
  - "tests/pg/fixtures/w4_l_seed.ts"
  - "tests/pg/w4_l_shipment.test.ts"
  - "tests/pg/w4_l_atomicity.test.ts"
  - "tests/pg/w4_l_driver.test.ts"
  - "tests/pg/w4_l_parcel_freight.test.ts"
  - "REPORT_W4_L-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/finance src/server/engines src/server/resources/domains src/app/api/v2 tests/pg/fixtures scripts/harness 및 rg -n -l -e createSalesJournalEntry -e journal-entries -e useShipmentCreator src apps scripts tests packages 결과로 출하와 전표 소비자를 확인했다. Get-Content -Encoding UTF8 -LiteralPath src/app/api/v2/shipments/route.ts 와 두 물류 자원 파일을 읽었다. logistics/w4 모듈과 추가 route 및 w4 시험/보고서는 신규 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/logistics/w4 && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 사용 한도로 두 번 중단(01:15·06:14). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "I/S/P의 승인 문서·LOT/예약과 A 결재, F 전표 함수의 caller client 계약이 합류해야 출하 원자 시험을 통과시킬 수 있다."
  - "C의 기사 제한 principal/공개 경로/RLS·파일, X 택배 outbox 실행기 합류 전 해당 필수 흐름은 차단이다. 실제 택배 업체 자격증명/운영 요청은 미확인이다."
---

## 실행 범위와 고정 규칙
읽기 조사 기준은 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0(2026-11-09)다. 이 파일은 초안이며 구현·시험 통과 증거가 아니다.
후속 구현은 별도 레인 루트에서만 한다. 포그라운드로만 실행한다. 하위 에이전트 금지. 커밋·push·배포·미리보기 배포 금지.
UTF-8 BOM 없이 작성하고 파일당 199줄 이하로 분리한다. 단언 삭제·압축·완화 금지. 기준선·예외 목록 완화 금지. 새 의존성·Firebase 호환 쓰기·옛 API 폴백 금지.
설계 문서 읽지 마라. A:/lanes/_K_RULES.md, 저장소 AGENTS.md·.agents/AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 화면 레인용 서버 수정 금지는 이 서버 계약의 owns에 한해서만 예외다. 그 밖의 서버·공용 v2·화면은 읽기 전용이다.
owns는 정확한 파일 목록이며 목록 밖 추가·수정·삭제 금지다. 기존 파일은 유지·보강하고 신규 경로는 제안이다. 추가 분할도 소유권부터 재고정한다.
시작·종료 git status --short와 git diff --name-only를 보고하고 기존 src/data/landing/slotManifest.generated.ts 변경을 보존한다.
마이그레이션·RLS/함수/인덱스 SQL·locale·registry/index·도메인 집계·공통 fields/common/zod/values·설정·래칫은 소유하지 않는다. SQL 본문/등록안/키·4개 번역을 REPORT로 C에 제출한다.
C는 공유 변경을 직렬 통합한다. 업무 4개 진행 중 C 작업이 필요하면 업무 하나를 대기시켜 슬롯을 반환한다. 무거운 PG/빌드 게이트는 전체 레인 합계 동시 2개 이하다.
구현 전 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/workers-best-practices/SKILL.md, C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md 원문을 읽는다.
Auth·Storage·RLS 관련은 C:/Users/cs376/.agents/skills/supabase/SKILL.md, R2·Workers 관련은 C:/Users/cs376/.agents/skills/cloudflare/SKILL.md도 읽는다. 표준 Postgres 단독, 업체 전용 사용처는 REPORT에 명시한다.

## 확인 사실과 인계 인터페이스
실행한 Get-Content에서 shipments/route.ts:16의 POST, :113의 createSalesJournalEntry 호출을 확인했다. 현재 승인 수주 전체행을 바로 출고하고 매출전표·주문 상태까지 같은 요청에서 쓴다.
inventory_logistics_logistics.ts는 PLANNED → INSTRUCTED → PICKED → SHIPPED → DELIVERED, dispatch-sheets는 DRAFT → RELEASED → CLOSED를 정의한다. parcel-issues의 재시도 상태는 실제 정의를 따른다.
I/S/P의 품목·LOT/시리얼·창고/위치·수주 UUID와 승인 상태, A의 결재 완료 증거, C의 실제 회사/지점·송신 경계가 선행한다. 없는 열은 C SQL 합류 후 정의와 함께 추가한다.
F만 src/server/finance/createSalesJournalEntry.ts를 소유한다. L은 기존 client/companyId/branchId/user_id/출하·거래처·금액/키 인자를 소비한다. F는 호출자 트랜잭션을 유지하고 이중 COMMIT하지 않는다.
출하·재고·전표·수주 갱신·감사/신호를 한 트랜잭션으로 묶는다. I 수불과 F 전표 계약 변경은 DTO·오류 코드·호출부 시험을 먼저 인계하며 타 레인 파일을 고치지 않는다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. w4_l_shipment.test.ts: 승인 수주 2행의 피킹/출하지시/LOT 출고를 요청하고 출하행·수불·잔액·전표·수주 재조회까지 단언한다. 부분 출하·취소 후 미출하 잔량도 확인한다.
2. w4_l_atomicity.test.ts: 두 번째 LOT 부족·F 전표 실패·동일/다른 키 동시 출고를 주입한다. 재고 1회 차감, 과출고 0, 반쪽 출하/전표/감사/신호 0을 먼저 실패로 확인한다.
3. w4_l_driver.test.ts: 다른 회사·다른 배차·변조/만료/철회/사용 완료 링크를 거부하고 노출 열·완료 1회·재전송 결과를 HTTP와 PG로 단언한다.
4. w4_l_parcel_freight.test.ts: 택배 timeout/외부 성공 후 응답 유실/재시도·운임 마감 경합에서 중복 송장/비용/전표 0과 실제 실패 상태 보존을 단언한다.

## 할 일 2번 — 피킹·출하·배차·기사
1. GET /api/v2/shipments/picking은 sales_order_id·from_location_id·행별 잔량/가용 LOT를 검증해 미리보기만 한다. POST /shipments는 기존 소비자 응답을 유지하고 새 부분 출하는 명시 행·수량/예약 UUID를 strict 검증한다.
2. POST /shipments/{id}/instruct·confirm·cancel의 입력은 row_version·행별 LOT/수량·사유로 고정한다. 원문 수주/잔량·예약/재고 행을 잠그고 상태/권한 재검사 후만 전이한다.
3. preview/예약은 출고가 아니다. 지시·피킹·확정의 구분, 예약 만료/해제, 부분 출하 잔량과 반품 인계(S)를 제공한다. 수불 확정 없는 SHIPPED 전이는 범용 자원 경로에서도 거부한다.
4. POST /logistics/dispatch와 /{id}/release에서 배차·기사·차량·출하 귀속/용량·중복 배정을 검사한다. 운송장/보험/LC 서식에 필요한 파일 UUID·출하 데이터를 T/C와 동결한다.
5. GET /logistics/driver/{token}, POST /{token}/complete는 배차·기사·회사·허용 동작·만료·철회에 묶인 제한 principal만 허용한다. C에 공개 경로 등록·RLS principal 경계를 제출한다.
6. 토큰 원문 저장·로그 금지, 검증용 값도 로그 금지다. 제한 응답은 배차 식별자·상태·필요 최소 배송 정보만이며 임의 회사/배차 지정·전체 고객/기사 목록 조회는 금지한다.
7. 완료 요청은 서버가 허용한 완료 동작·증빙 file_id·작업 키만 받는다. C 파일 AVAILABLE·owner 범위를 검증하고 완료/증빙/감사/신호를 원자 처리한다.

## 할 일 3번 — 택배·운임·물류 집계
1. POST /logistics/parcel은 출하·계약 UUID를 받아 발행 작업을 outbox에 원자 기록한다. /parcel/{id}/retry는 원래 작업 키/외부 요청 식별자를 유지하며 QUEUED를 발행 완료로 응답하지 않는다.
2. C/X의 lease·재시도·DEAD 인터페이스를 소비하고 parcel.ts에 업무별 처리만 둔다. X 실행기 파일·C 송신 hosts는 직접 고치지 않는다. 제공업체 요청/응답 최소 필드와 조회 복구를 먼저 합의한다.
3. POST /logistics/freight/{id}/close는 출하별 비용 합계·확정/취소 정책과 F 전표 연결을 검증한다. 확정 비용 직접 덮어쓰기를 막고 조정행으로 정정한다.
4. GET /logistics/overview는 기간·지점별 미출하/배송/실패/운임 KPI와 추적 정보를 허용 열로 반환한다. 자동입고는 I의 원자 수불 API 인계 후 연결하며 수주 입출고를 추측 생성하지 않는다.

## 공통 수용 경계
v2 쓰기는 defineRoute → app.begin_request → 서버 권한 + RLS → 같은 PG 트랜잭션의 DML·감사·변경 신호다. 모든 쓰기에 Idempotency-Key, strict Zod, 회사/지점·행 소유자 검증을 둔다.
회사 UUID·지점·역할·승인자·금액/수량·상태를 클라이언트 주장만으로 신뢰하지 않는다. HQ/ALL·회사 코드·쉼표/%2C 목록은 UUID 자리에 허용하지 않는다.
같은 키/같은 본문은 같은 결과, 같은 키/다른 본문은 409, 다른 키 동시 요청도 업무 중복 0이다. 조회 실패·timeout·예외 때 성공 처리 금지. 실패 시 업무행·멱등 성공 기록·신호가 남지 않는다.
빈 값/null/공백/대소문자/인코딩/중복/0·음수·상한·경계일·권한 밖 회사/지점·탈퇴/만료 소속·점검 계정·동시 요청을 시험한다. KST 헬퍼와 정확한 정수/십진 연산을 쓴다.
비밀값은 서버 환경변수만, 응답은 명시적 허용 열만이다. 암호문·해시·토큰·전화·이메일·주민번호·계좌·주소를 로그·오류·REPORT·URL·CSV에 노출하지 않는다.
외부 호출은 C의 공용 송신 함수만 쓴다. 허용 호스트·개인정보 최소화/마스킹·항목명 감사·오류 보고 본문/쿠키/인증 제거를 관통 시험한다. 바이너리 원문은 자동 마스킹된 것으로 간주하지 않는다.
C 공통 송신·공개 인증·응답 열·RLS의 결함은 실패 입력·파일:줄·제출안으로 인계한다. 미합류 상태를 우회하거나 전체 통과로 보고하지 않는다.

## 완료 판정 명령과 보고
첫 실행은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_l_shipment.test.ts 이다. 실패 원인·명령·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다.
HTTP+PG 시험은 실제 v2 route의 Request/Response·인증·권한·트랜잭션과 실제 격리 PG를 관통한다. DB·route·인증 목, 문자열 검사만으로 대체 금지. 접속/컴파일 실패는 기능 RED 증거가 아니다.
verify의 && 명령은 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. PG·필수 인터페이스 부재는 SKIP 통과가 아니라 차단이다. 현재 초안 작성 중에는 실행하지 않는다.
시작·종료 npm.cmd audit --omit=dev --json을 별도 실행해 원문 exit code와 수량 비교를 남긴다. audit-guard만으로 moderate 증가까지 검증됐다고 쓰지 않는다.
기준 moderate 13·high 0·critical 0 및 시작 시 더 낮은 값을 각각 유지한다. 수량 증가·조회/JSON 실패는 실패다. verify의 audit-guard는 npm audit --omit=dev 비교도 수행하나 위 추가 비교를 생략하지 않는다.
export·함수·스키마·열·resource_type 소비자를 rg -n으로 src apps scripts tests packages 전수 추적한다. 다른 앱/외부 partners-recruiting도 확인하며 접근 불가는 미확인·미합류로 보고한다.
REPORT에 DTO·메서드·상태·오류 코드·권한·호출부·C 제출안·변경 파일·각 명령 exit code·Tests/skip·실제 PG 재조회 결과를 적는다. 기존 원문 단언 변경은 소유자와 동등 이상 행동 시험으로만 한다.
Firebase 전체 시작/종료 수치와 이 owns의 제거 집합을 분리한다. S는 U 화면 연결·R 삭제 완료를 뜻하지 않는다. 필수 흐름 미실행·공유 변경 미합류면 부분/차단이다.
서버 연결 이정표 최종 승인은 클로드 주관 security-audit run-1~3 순차 완료와 각 두 검증기 통과 후다. 실제 서비스 자격증명·개인정보를 시험 산출물에 저장하지 않는다.



## 이어받기 (attempt 2, 안티) — 이 절만 하면 된다
앞선 코덱스가 사용 한도로 중단한 작업을 이어받는다. 설계 문서는 읽지 마라.
1. `git log -6 --stat` 과 있으면 REPORT 파일을 먼저 보고, 이미 된 것은 다시 하지 말고 이 계약 할 일 중 남은 항목만 끝까지 구현한다.
2. 시험은 실제 HTTP+PG 로. Playwright 가 있다면 page.route·route.fulfill·page.evaluate(fetch) 로 /api/v2 를 꾸미지 마라. WSL 종료·Docker 재시작 금지.
3. 단위 전체 `npx vitest run`·src/server·PG 전체·tsc·client-secret-guard·error-leak-guard·line-guard 를 포그라운드로(Postgres 확인 후) 돌려 원문 줄을 REPORT 최종 검증 절에.

## W4 합류 보정 (attempt 3) — 이 절만 하면 된다
설계 문서는 읽지 마라. 이 레인에 통합 브랜치(rebuild/pgr2-int)가 방금 병합됐다 — P-S 구매·I-S 재고·S-S 영업·T-S 무역·B-S·X-S·U-S·Z-S·D-S·B-U·I-U·S-U 가 들어 있다.
1. **503 막음 해제**: 이 레인 코드의 `*_REQUIRED`·`*_UNSUPPORTED` 503 중 지금 저장소에 있는 함수로 연결할 수 있는 것은 실제 연결로 바꾸고, 그 시험을 503 단언에서 성공 흐름 단언으로 바꾼다(롤백·동시성·권한 거부+부수효과 0 포함). 아직 없는 묶음 때문에 못 하는 것만 REPORT 에 "남은 막음" 표(코드 파일:줄 | 기다리는 묶음)로.
2. **깨진 기존 시험**: 단언을 지우거나 느슨하게 하지 말고 동등 이상으로 전환한다. 의도된 동작 변경이면 이 계약의 원래 할 일 줄을 인용한다. 인용 못 하면 회귀로 보고 코드를 고친다.
3. 아래 레인별 항목.
4. 검증 — 포그라운드, Postgres 127.0.0.1:5432 확인 후, 하나라도 빠지면 미완료: `npx tsc --noEmit`, 단위 전체 `npx vitest run`, UI `npx vitest run -c vitest.ui.config.mts`, PG 전체 `npx vitest run -c vitest.pg.config.mts`, client-secret-guard·error-leak-guard·line-guard. 요약 줄 원문을 REPORT 최종 검증 절에. 부분 실행으로 통과라 쓰지 마라. 커밋 금지. BOM 없이. 비밀값 출력 금지. WSL 종료·Docker 재시작 금지.
- `pgr3_3_flow_logistics:20` readOnly 405 회귀 처리(전용 경로로 전환 또는 회귀 수정).
- 출하 지시·확정·취소, 배차 release, 기사 토큰·complete, 택배 retry, 운임 close 중 통합 브랜치의 I-S 재고·S-S 영업으로 이제 연결 가능한 것을 구현하고 시험 1-1·1-3·1-4 를 성공 흐름으로.
