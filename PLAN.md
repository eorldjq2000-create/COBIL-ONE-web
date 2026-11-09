---
intent: "W4 실물·장부 N-S — 생산·계획·설비·원가의 v2 서버·상태 전이·HTTP/PG 수용 계약을 고정한다."
risk: high
bundle: "BOM·계획·자재 투입·산출·WIP·월 원가와 설비 능력을 함께 고정해야 생산 완료의 부분 성공과 잘못된 가용량 전파를 막을 수 있다."
owns:
  - "src/server/crp/**"
  - "tests/pg/pgr5_crp_*.test.ts"
  - "tests/pg/pgr3_1_*.test.ts"
  - "tests/pg/pgr3_3_flow_subcontract.test.ts"
  - "tests/pg/pgr3_4_*.test.ts"
  - "tests/pg/w4_n_*.test.ts"
  - "src/server/engines/costing/buildInputs.ts"
  - "src/server/engines/costing/calcAllocation.ts"
  - "src/server/engines/costing/calcMoney.ts"
  - "src/server/engines/costing/calcMonthly.ts"
  - "src/server/engines/costing/calcVariance.ts"
  - "src/server/engines/costing/period.ts"
  - "src/server/engines/costing/read.ts"
  - "src/server/engines/costing/readSources.ts"
  - "src/server/engines/costing/run.ts"
  - "src/server/engines/costing/schema.ts"
  - "src/server/engines/costing/types.ts"
  - "src/server/engines/crp/buildPlans.ts"
  - "src/server/engines/crp/calc.ts"
  - "src/server/engines/crp/calcBuckets.ts"
  - "src/server/engines/crp/calcDecimal.ts"
  - "src/server/engines/crp/readInputs.ts"
  - "src/server/engines/crp/run.ts"
  - "src/server/engines/crp/schema.ts"
  - "src/server/engines/crp/types.ts"
  - "src/server/engines/mrp/calc.ts"
  - "src/server/engines/mrp/calcBom.ts"
  - "src/server/engines/mrp/calcDates.ts"
  - "src/server/engines/mrp/calcNumeric.ts"
  - "src/server/engines/mrp/loadInput.ts"
  - "src/server/engines/mrp/loadSupplies.ts"
  - "src/server/engines/mrp/read.ts"
  - "src/server/engines/mrp/run.ts"
  - "src/server/engines/mrp/saveResult.ts"
  - "src/server/engines/mrp/schema.ts"
  - "src/server/engines/mrp/types.ts"
  - "src/app/api/v2/engines/costing/[id]/route.ts"
  - "src/app/api/v2/engines/costing/route.ts"
  - "src/app/api/v2/engines/costing/run/route.ts"
  - "src/app/api/v2/engines/crp/[id]/route.ts"
  - "src/app/api/v2/engines/crp/run/route.ts"
  - "src/app/api/v2/engines/mrp/[id]/route.ts"
  - "src/app/api/v2/engines/mrp/route.ts"
  - "src/app/api/v2/engines/mrp/run/route.ts"
  - "src/server/resources/domains/production_planning_prod.ts"
  - "src/server/resources/domains/production_planning_order.ts"
  - "src/server/resources/domains/production_planning_mrp.ts"
  - "src/server/resources/domains/production_planning_equip.ts"
  - "src/server/resources/domains/master2_eco.ts"
  - "src/server/resources/domains/inventory_logistics_subcontract.ts"
  - "src/server/production/w4/schema.ts"
  - "src/server/production/w4/bomRouting.ts"
  - "src/server/production/w4/eco.ts"
  - "src/server/production/w4/forecastMps.ts"
  - "src/server/production/w4/recommendation.ts"
  - "src/server/production/w4/execution.ts"
  - "src/server/production/w4/materials.ts"
  - "src/server/production/w4/output.ts"
  - "src/server/production/w4/subcontract.ts"
  - "src/server/production/w4/equipment.ts"
  - "src/server/production/w4/shiftCapacity.ts"
  - "src/server/production/w4/execution.test.ts"
  - "src/app/api/v2/production/bom-routing/route.ts"
  - "src/app/api/v2/production/eco/route.ts"
  - "src/app/api/v2/production/forecast-mps/route.ts"
  - "src/app/api/v2/production/recommendations/route.ts"
  - "src/app/api/v2/production/materials/route.ts"
  - "src/app/api/v2/production/outputs/route.ts"
  - "src/app/api/v2/production/subcontract/route.ts"
  - "src/app/api/v2/production/equipment/route.ts"
  - "src/app/api/v2/production/overview/route.ts"
  - "src/app/api/v2/production/[id]/complete/route.ts"
  - "tests/pg/fixtures/w4_n_env.ts"
  - "tests/pg/fixtures/w4_n_seed.ts"
  - "tests/pg/w4_n_execution.test.ts"
  - "tests/pg/w4_n_atomicity.test.ts"
  - "tests/pg/w4_n_planning.test.ts"
  - "tests/pg/w4_n_shift_equipment.test.ts"
  - "tests/pg/w4_n_subcontract_eco.test.ts"
  - "REPORT_W4_N-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/finance src/server/engines src/server/resources/domains src/app/api/v2 tests/pg/fixtures scripts/harness 및 rg -n -l -e runMrp -e runCrp -e runCosting -e production-orders src apps scripts tests packages 로 기존 엔진/호출부를 확인했다. Get-Content로 생산 정의와 crp/readInputs.ts, costing/period.ts를 읽었다. production/w4 모듈과 추가 route 및 w4 시험/보고서는 신규 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/production/w4 src/server/engines/mrp src/server/engines/crp src/server/engines/costing && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 사용 한도로 두 번 중단(01:16·06:16). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "H-S가 먼저 제공하는 근무조 읽기 함수/HTTP DTO와 버전·야간/휴일 규칙을 소비한다. N이 H 정의/함수 파일을 함께 소유하지 않는다."
  - "I 수불·P 권고 구매 변환·F 원가 전표·C SQL/등록 합류 전 해당 원자 시험은 차단이다. 실제 PG 실행 및 외부 소비자 호환성은 아직 미확인이다."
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
Get-Content 확인: production_planning_prod.ts의 BOM 구성행, production_planning_order.ts의 WIP/원가행, inventory_logistics_subcontract.ts의 외주 하위행은 readOnly다. 전용 처리 없이 범용 POST로 열지 않는다.
기존 mrp/crp/costing 실행·읽기 route와 엔진이 있다. crp/readInputs.ts는 확정 MRP·공정·설비 능력을 읽는다. costing/period.ts는 기간 중복/직전월·지점 변경을 거부한다.
I의 자재/창고/LOT·수불, S/P의 문서 UUID·확정 상태, A의 결재 완료, F의 전표/마감 보호 경계를 소비한다. 다른 레인 원장 서비스와 C 공용 모듈을 수정하지 않는다.
H가 src/server/hr/w4/shiftCapacity.ts의 readShiftCapacity(client, {companyId,branchId,starts_on,ends_on,shift_pattern_id?})와 GET /api/v2/hr/shift-capacity를 먼저 제공한다. N은 같은 client 함수를 import하고 HTTP는 N-U가 소비한다. H 파일 소유권을 가져오지 않는다.
H/N 인계는 회사·지점·기간·근무조 UUID·KST 근무일·시작/종료·휴게·유효 순가용분·버전·오류다. 개인/급여 자료 없이 집계하고 누락/불능을 기본 8시간·0분으로 대체하지 않는다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. w4_n_execution.test.ts: 승인 BOM/공정 → 생산지시 → 자재 LOT 투입 → 양품/부산물/불량 실적 → 완료 → 재고/WIP/원가 재조회를 관통한다.
2. w4_n_atomicity.test.ts: 두 번째 자재 부족·완료 직전 예외·다른 키 동시 완료에서 과소비/중복 산출 0, 재고/실적/WIP/원가/감사/신호 전체 롤백을 먼저 실패로 확인한다.
3. w4_n_planning.test.ts: 예측/MPS 헤더+행·MRP/CRP 실행과 권고→구매/생산 변환을 재실행하고 UUID 연결/중복 0을 단언한다. 미확정 MRP·BOM 순환·기간 겹침·상한을 거부한다.
4. w4_n_shift_equipment.test.ts: H의 실제 읽기 함수·PG 데이터로 야간/휴일/휴게·지점 밖 조·삭제 조·일정 변경 경합을 검증한다. H 오류 시 CRP 계산·생산 변경 0, 설비 정지/OEE 분모/분자도 재조회한다.
5. w4_n_subcontract_eco.test.ts: 외주 지급→부분 수령→잔량→정산과 ECO 승인/효력일 적용을 시험한다. 타사/미승인/중복 개정·마감 기간·부분 실패는 행/수불/원가를 남기지 않는다.

## 할 일 2번 — 생산 실행·BOM/ECO·외주
1. /api/v2/production/bom-routing은 action·헤더 UUID·row_version·구성/공정행을 strict 검증해 함께 저장한다. BOM 유효기간/수율·중복/순환·공정 순서·작업장 UUID를 검증하고 승인 후 불변을 강제한다.
2. /production/eco는 영향/도면 file_id·개정·적용일·결재를 검증한다. C의 AVAILABLE/소유 범위 확인 뒤 적용하며 진행 생산지시의 BOM 스냅샷을 새 개정으로 덮어쓰지 않는다.
3. /production/materials·outputs는 지시·행 UUID·창고/LOT/시리얼·수량·row_version을 받는다. 서버가 source/수불 UUID를 공급하고 자재 부족/보류 LOT·과다 실적·중복 작업을 차단한다.
4. POST /production/{id}/complete는 최신 지시/실적/예약을 잠가 수율·불량·정산 조건을 재검사한다. 자재 출고·산출 입고·실적·WIP·원가 근거·지시 상태·감사/신호를 한 트랜잭션으로 처리한다.
5. 범용 production-orders 전이·production-materials/outputs 변경으로 완료 검증을 우회하지 못하게 정의를 보강한다. 확정 실적 정정은 원본 보존·역수불/조정으로 하며 마감월 직접 수정은 거부한다.
6. /production/subcontract는 발주 헤더+행·지급·수령·정산 action을 분리한다. P의 발주/거래처 UUID, I의 업체 보관재고, F의 비용/전표 경계를 고정하고 같은 원천에 지급/수령/정산 중복을 막는다.

## 할 일 3번 — 계획·능력·설비·원가
1. /production/forecast-mps는 예측 헤더+bucket·MPS 헤더+item 행의 저장/실행/확정/개정을 제공한다. 버전·기간·품목/단위·음수·중복 bucket·부모 확정 후 행 수정을 검증한다.
2. 기존 /engines/mrp·crp·costing의 계산/스냅샷/parity를 재사용한다. /production/recommendations는 원천 requirement UUID·목적 종류·row_version·키로 P 구매요청/생산지시를 한 번만 만든다.
3. P 쓰기는 P의 caller client 서비스/원자 계약으로 인계한다. 제공 전 임의 HTTP 호출을 트랜잭션인 것처럼 쓰지 않고 해당 변환을 차단한다.
4. shiftCapacity.ts 어댑터는 H 함수를 같은 PG client로 호출하고 기간 스냅샷/버전을 검증한다. N의 설비/작업장↔근무조 UUID 매핑은 C SQL 합류 후 저장한다. 기존 설비 수/가용시간과 조별 순가용분을 중복 합산하지 않으며 단위·휴일·자정 경계를 동결한다.
5. H 일정 변경과 CRP 저장의 경합은 잠금/버전으로 충돌 또는 일관된 스냅샷만 허용한다. H 인터페이스 미합류·조회 실패를 0원가/0가용량 성공으로 만들지 않는다.
6. /production/equipment는 설비/금형·정비계획/작업·정지 이벤트·정비 비용과 작업지시를 연결한다. 미세정지/Shadow Tracker·OEE/MTBF/MTTR·KPI는 기간/설비/지점별 근거행으로 집계한다.
7. 월 원가/WIP·실제/표준 차이·배부 기준은 정확한 십진/정수와 기존 직전월/기간 보호를 유지한다. F 전표 요청/마감 잠금과 연결하며 원가 POSTED 후 직접 덮어쓰기를 거부한다.
8. /production/overview는 계획/실적/불량/설비/원가 집계를 명시 열로 반환한다. 공용 analytics는 D/C에 DTO·집계 근거를 제출하고 N이 소유하지 않는다.

## 공통 수용 경계
v2 쓰기는 defineRoute → app.begin_request → 서버 권한 + RLS → 같은 PG 트랜잭션의 DML·감사·변경 신호다. 모든 쓰기에 Idempotency-Key, strict Zod, 회사/지점·행 소유자 검증을 둔다.
회사 UUID·지점·역할·승인자·금액/수량·상태를 클라이언트 주장만으로 신뢰하지 않는다. HQ/ALL·회사 코드·쉼표/%2C 목록은 UUID 자리에 허용하지 않는다.
같은 키/같은 본문은 같은 결과, 같은 키/다른 본문은 409, 다른 키 동시 요청도 업무 중복 0이다. 조회 실패·timeout·예외 때 성공 처리 금지. 실패 시 업무행·멱등 성공 기록·신호가 남지 않는다.
빈 값/null/공백/대소문자/인코딩/중복/0·음수·상한·경계일·권한 밖 회사/지점·탈퇴/만료 소속·점검 계정·동시 요청을 시험한다. KST 헬퍼와 정확한 정수/십진 연산을 쓴다.
비밀값은 서버 환경변수만, 응답은 명시적 허용 열만이다. 암호문·해시·토큰·전화·이메일·주민번호·계좌·주소를 로그·오류·REPORT·URL·CSV에 노출하지 않는다.
외부 호출은 C의 공용 송신 함수만 쓴다. 허용 호스트·개인정보 최소화/마스킹·항목명 감사·오류 보고 본문/쿠키/인증 제거를 관통 시험한다. 바이너리 원문은 자동 마스킹된 것으로 간주하지 않는다.
C 공통 송신·공개 인증·응답 열·RLS의 결함은 실패 입력·파일:줄·제출안으로 인계한다. 미합류 상태를 우회하거나 전체 통과로 보고하지 않는다.

## 완료 판정 명령과 보고
첫 실행은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_n_execution.test.ts 이다. 실패 원인·명령·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다.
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
- **최우선 회귀**: `crp/readInputs.ts:17` 이 항상 503 인 readProductionShiftCapacity 를 불러 CRP 전체(pgr5_crp_* 19건)가 깨졌다. H-S 가 아직 합류 전이면 기존 CRP 입력 경로를 그대로 쓰도록 되돌리고, 어댑터는 H 합류 뒤 연결로 남긴다.
- 범용 자원 readOnly 로 깨진 pgr3_1_flows·pgr3_1_registry·pgr3_3_flow_subcontract·pgr3_4_flow_* 를 전용 경로로 전환하거나 readOnly 를 되돌린다.
- 자재 투입·실적·완료(2-3, 2-4), 외주(2-6) 중 I-S 재고로 이제 연결 가능한 것을 구현.
