---
intent: "W4 실물·장부 F-S — 회계·세무·은행·예산의 v2 서버·상태 전이·HTTP/PG 수용 계약을 고정한다."
risk: high
bundle: "수기 전표·대차·확정·역분개·기간 마감과 은행·세무·예산의 파생 원장을 함께 고정해야 금액 중복과 마감 우회를 차단할 수 있다."
owns:
  - "tests/pg/pgr3_5_*.test.ts"
  - "tests/pg/pgr3_6_*.test.ts"
  - "tests/pg/w4_f_*.test.ts"
  - "src/server/resources/registry.ts"
  - "db/migrations/0036_w4_finance.sql"
  - "src/server/finance/createSalesJournalEntry.ts"
  - "src/server/finance/ledger/generalLedgerService.ts"
  - "src/server/finance/ledger/trialBalanceService.ts"
  - "src/server/finance/ledger/types.ts"
  - "src/server/finance/money.ts"
  - "src/server/finance/tax.ts"
  - "src/server/engines/bankrec/calc.ts"
  - "src/server/engines/bankrec/context.ts"
  - "src/server/engines/bankrec/inputs.ts"
  - "src/server/engines/bankrec/manual.ts"
  - "src/server/engines/bankrec/read.ts"
  - "src/server/engines/bankrec/run.ts"
  - "src/server/engines/bankrec/schema.ts"
  - "src/server/engines/bankrec/write.ts"
  - "src/server/engines/budget/calc.ts"
  - "src/server/engines/budget/calcActuals.ts"
  - "src/server/engines/budget/calcLines.ts"
  - "src/server/engines/budget/checkExpense.ts"
  - "src/server/engines/budget/conflict.ts"
  - "src/server/engines/budget/loadBudget.ts"
  - "src/server/engines/budget/loadSources.ts"
  - "src/server/engines/budget/schema.ts"
  - "src/server/engines/budget/snapshot.ts"
  - "src/server/engines/budget/types.ts"
  - "src/server/engines/depreciation/calc.ts"
  - "src/server/engines/depreciation/calcTypes.ts"
  - "src/server/engines/depreciation/calcValidation.ts"
  - "src/server/engines/depreciation/calendar.ts"
  - "src/server/engines/depreciation/runDepreciation.ts"
  - "src/server/engines/openitem/allocate.ts"
  - "src/server/engines/openitem/calc.ts"
  - "src/server/engines/openitem/calcAllocation.ts"
  - "src/server/engines/openitem/items.ts"
  - "src/server/engines/openitem/load.ts"
  - "src/server/engines/openitem/period.ts"
  - "src/server/engines/openitem/report.ts"
  - "src/server/engines/openitem/run.ts"
  - "src/server/engines/openitem/schema.ts"
  - "src/server/engines/vat/calc.ts"
  - "src/server/engines/vat/read.ts"
  - "src/server/engines/vat/run.ts"
  - "src/server/engines/vat/schema.ts"
  - "src/server/engines/vat/scope.ts"
  - "src/server/engines/vat/sources.ts"
  - "src/app/api/v2/engines/bankrec/[id]/candidates/route.ts"
  - "src/app/api/v2/engines/bankrec/[id]/confirm/route.ts"
  - "src/app/api/v2/engines/bankrec/[id]/match/route.ts"
  - "src/app/api/v2/engines/bankrec/[id]/unmatch/route.ts"
  - "src/app/api/v2/engines/bankrec/route.ts"
  - "src/app/api/v2/engines/bankrec/run/route.ts"
  - "src/app/api/v2/engines/budget/[id]/route.ts"
  - "src/app/api/v2/engines/budget/route.ts"
  - "src/app/api/v2/engines/budget/run/route.ts"
  - "src/app/api/v2/engines/depreciation/[assetId]/route.ts"
  - "src/app/api/v2/engines/depreciation/route.ts"
  - "src/app/api/v2/engines/depreciation/run/route.ts"
  - "src/app/api/v2/engines/openitem/aging/route.ts"
  - "src/app/api/v2/engines/openitem/balances/route.ts"
  - "src/app/api/v2/engines/openitem/run/route.ts"
  - "src/app/api/v2/engines/vat/[id]/route.ts"
  - "src/app/api/v2/engines/vat/route.ts"
  - "src/app/api/v2/engines/vat/run/route.ts"
  - "src/app/api/v2/journal-entries/route.ts"
  - "src/app/api/v2/ledger/general-ledger/route.ts"
  - "src/app/api/v2/ledger/trial-balance/route.ts"
  - "src/server/resources/domains/bank_budget_payroll_bank.ts"
  - "src/server/resources/domains/bank_budget_payroll_budget.ts"
  - "src/server/resources/domains/bank_budget_payroll_expense.ts"
  - "src/server/resources/domains/quality_finance_accounts.ts"
  - "src/server/resources/domains/quality_finance_journals.ts"
  - "src/server/resources/domains/quality_finance_tax.ts"
  - "src/server/finance/w4/schema.ts"
  - "src/server/finance/w4/read.ts"
  - "src/server/finance/w4/write.ts"
  - "src/server/finance/w4/confirm.ts"
  - "src/server/finance/w4/reverse.ts"
  - "src/server/finance/w4/period.ts"
  - "src/server/finance/w4/bankCards.ts"
  - "src/server/finance/w4/expenseBudget.ts"
  - "src/server/finance/w4/taxInvoice.ts"
  - "src/server/finance/w4/assets.ts"
  - "src/server/finance/w4/treasury.ts"
  - "src/server/finance/w4/statements.ts"
  - "src/server/finance/w4/journal.test.ts"
  - "src/server/finance/w4/journalTools.ts"
  - "src/app/api/v2/finance/journal-tools/route.ts"
  - "src/server/import/targets/journal-entry.ts"
  - "src/app/api/v2/journal-entries/[id]/route.ts"
  - "src/app/api/v2/journal-entries/[id]/confirm/route.ts"
  - "src/app/api/v2/journal-entries/[id]/reverse/route.ts"
  - "src/app/api/v2/finance/periods/route.ts"
  - "src/app/api/v2/finance/bank-cards/route.ts"
  - "src/app/api/v2/finance/expenses/route.ts"
  - "src/app/api/v2/finance/budget-lines/route.ts"
  - "src/app/api/v2/finance/tax-invoices/route.ts"
  - "src/app/api/v2/finance/assets/route.ts"
  - "src/app/api/v2/finance/treasury/route.ts"
  - "src/app/api/v2/finance/statements/route.ts"
  - "tests/pg/fixtures/w4_f_env.ts"
  - "tests/pg/fixtures/w4_f_seed.ts"
  - "tests/pg/w4_f_journal.test.ts"
  - "tests/pg/w4_f_journal_atomicity.test.ts"
  - "tests/pg/w4_f_period.test.ts"
  - "tests/pg/w4_f_bank_budget.test.ts"
  - "tests/pg/w4_f_tax_assets.test.ts"
  - "REPORT_W4_F-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/finance src/server/engines src/server/resources/domains src/app/api/v2 tests/pg/fixtures scripts/harness 및 rg -n -e createSalesJournalEntry -e 'export const' src/server/finance/createSalesJournalEntry.ts src/app/api/v2/journal-entries/route.ts src/app/api/v2/shipments/route.ts 로 GET 전용과 매출전표 쓰기를 확인했다. Get-Content로 전표/회계 자원과 기존 마감 트리거를 읽었다. finance/w4 및 추가 route, journal-entry.ts target, w4 시험/보고서는 신규 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/finance src/server/engines/bankrec src/server/engines/budget src/server/engines/depreciation src/server/engines/openitem src/server/engines/vat && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 사용 한도로 두 번 중단(01:16·06:15). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "수기 헤더+행 POST·대차·확정·역분개·마감월 수정 거부의 HTTP+PG는 필수다. PG/기간 SQL·C 등록 부재로 SKIP하여 F-S 통과를 선언할 수 없다."
  - "L 출하 함수는 F 단독 수정이며 H 급여/N 원가 전표 DTO를 먼저 동결한다. C의 기간 경합/RLS/SQL·import/송신과 X 외부 실행기, 실제 은행/세무 제공업체 연결은 합류 검증 전 미확인이다."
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
Get-Content와 rg 확인: src/app/api/v2/journal-entries/route.ts:3은 GET만 있다. 서버 전표 쓰기는 src/server/finance/createSalesJournalEntry.ts:21의 매출전표 함수뿐이며 출하 POST:113이 호출한다.
quality_finance_journals.ts는 헤더 범용 생성/POSTED 전이와 readOnly journal-lines를 정의한다. 이것을 수기 헤더+행 작성 완료로 인정하지 않는다. 전용 쓰기와 범용 우회 차단을 함께 제공한다.
0001_init.sql:3928 마감 잠금, :4007 회계기간, :4041 확정 불변, :4067 대차 검증을 확인했다. 기존 트리거를 끄거나 약화하지 않는다. 기간 구간 이동·경합 보강 SQL은 C에 제출한다.
L은 createSalesJournalEntry의 기존 인자/반환과 caller client 트랜잭션을 소비한다. F만 함수·money/tax를 고치며 L 출하·H 급여·N 원가의 확정 전표 요청 DTO를 먼저 동결한다.
A의 결재 UUID/완료 증거, I의 평가 결과, C의 마이그레이션·import 등록·공용 송신·허용 열 합류가 필요하다. CRP를 결산 API로 사용하지 않는다.

## 할 일 1번 — 수기 전표 실패 시험 먼저(필수 HTTP+PG)
1. w4_f_journal.test.ts: POST /api/v2/journal-entries에 수기 헤더와 차변 1100/대변 1000+100의 3행을 보내 DRAFT 1건·행 3건·서버 합계·번호를 재조회하고 confirm 후 POSTED·원장/시산표 반영을 검증한다.
2. 같은 시험에서 빈 행·불균형 1100/1099·양변 동시 금액·0원·음수·상한 초과·타사/만료 계정·허구 열을 거부한다. 실패 헤더/행/멱등 성공 기록 0을 PG로 확인한다.
3. w4_f_journal_atomicity.test.ts: 두 번째 행 FK 실패·확정 중 예외·동일 키 재시도·다른 키 동시 확정/역분개를 주입한다. 원본 1건, 역분개 최대 1건, 반쪽 행/원장/감사/신호 0을 단언한다.
4. w4_f_period.test.ts: 마감월 DRAFT 헤더 PATCH·행 교체·확정·과거월 생성·역분개 거부, 마감월에서 열린 월로 날짜만 옮기는 우회 거부를 HTTP+PG로 시험한다. 이전/새 기간을 모두 검사한다.
5. 같은 시험에서 CLOSED 회계기간·ACCOUNTING 잠금·기간 미정의·마감/수정 동시 요청을 각각 검증한다. 거부 뒤 헤더/행/버전/원장 불변, POSTED 직접 수정/취소 및 범용 r 전이 우회 거부를 단언한다.
6. POSTED 원본에 reverse를 보내 차대가 뒤집힌 새 POSTED 전표·reversal_of_id·원장 상쇄를 재조회한다. 원본 불변과 적법한 열린 역분개일을 확인한다. 필수 시험을 계산 단위 시험으로 대체하지 않는다.

## 할 일 2번 — 헤더+행·대차·확정·역분개·마감
1. 신규 POST 입력은 {header:{posting_date,description},lines:[{account_id,dimension_id?,party_id?,base_debit_amount,base_credit_amount,memo?}]}다. 2~500행, KRW 정수 문자열·열별 길이/상한을 strict 검증한다.
2. 상태/번호/작성자/company/branch/source/reversal/posted 필드는 서버가 공급한다. 각 행은 양변 중 하나만 양수, 서버 합계가 양수이며 차대 동일해야 저장·확정된다. Number 부동소수 연산 금지다.
3. GET /journal-entries와 /{id}는 기존 items/lines 소비자를 유지하며 허용 열만 반환한다. PATCH /{id}는 row_version·header·전체 lines를 받아 DRAFT에서만 원자 교체한다.
4. POST /{id}/confirm은 row_version, /{id}/reverse는 row_version·posting_date·reason을 받는다. 헤더/기간/원본 잠금 후 계정 유효성·지점·결재·대차·마감 여부를 재검사하고 감사/신호까지 같은 트랜잭션으로 처리한다.
5. 역분개는 원본을 변경하지 않고 reversal_of_id를 가진 새 헤더/반대 분개행을 원자 확정한다. 원본월이 닫혔으면 원본 변경 없이 허용된 열린 월에만 정정하며 닫힌 역분개일은 거부한다.
6. resource 정의에서 범용 생성/행 쓰기/POSTED 전이/취소로 대차·마감 검사를 우회하지 못하게 막는다. journal-lines 등 파생 readOnly를 해제하지 않는다. SQL 직접 접근도 RLS·트리거로 막는다.
7. period.ts와 POST /finance/periods는 action·기간 UUID·row_version·사유를 검증하여 체크/마감/재개·손익대체를 수행한다. 마감과 모든 쓰기는 같은 잠금 순서를 사용한다.
8. 이전/새 날짜·회계기간·연도/모듈 잠금·연결 행을 함께 검사하고 새 역분개 UNIQUE·기간 경합·보호 함수 보강안을 C에 제출한다. C 합류 전 필수 마감 시험은 차단으로 남긴다.
9. createSalesJournalEntry의 KST·정확한 금액·필수 계정 선택을 보강해 기존 L 호출 응답을 유지한다. 수기/출하/급여/원가/자산/수입 전표는 동일 보호 경계를 사용한다. journal-entry.ts import target은 같은 서비스로 검증/작성하고 C에 등록 제출한다.

## 할 일 3번 — 은행·세무·예산 잔여 기능
1. w4_f_bank_budget.test.ts에서 계좌 암호화/MFA·중복 은행/카드 수집·대사 매칭/취소·미결 수동채권/배부취소·예산 초과 동시 지출을 HTTP+PG로 검증한다.
2. /finance/bank-cards는 계좌 등록·수집/수동 내역·분개 작업, /finance/expenses는 제목/메모/분류/지점·행 저장/취소와 결재/전표, /finance/budget-lines는 편성행/정책 저장·승인·지출통제를 명시 action으로 strict 분리한다.
3. 기존 bankrec/budget/openitem 엔진을 재사용한다. outbox 기반 CODEF 인증/수집은 C 송신·X 실행기로만 처리하고 계좌 원문·암호문·raw_payload를 응답/로그로 내보내지 않는다.
4. w4_f_tax_assets.test.ts에서 세금계산서 발행/수정/취소·외부 성공 응답 유실·VAT 원천 대사·자산 처분 전표/상각 중복·연 마감을 검증한다. 실패 상태 보존과 재시도 중복 0이 필수다.
5. /finance/tax-invoices는 헤더+행·발행/정정/취소·상태, /finance/assets는 처분/감가 전표, /finance/treasury는 개시잔액/수지·예측, /finance/statements는 재무제표/비교/내보내기와 현금/손익/경비/지점 KPI를 제공한다.
6. 기존 VAT/depreciation/원장/시산표 계산과 parity 단언을 유지한다. 홈택스/팝빌은 실제 허용 제공업체·요청 식별자·outbox 상태를 C/X에 동결하며 미발행을 성공으로 표시하지 않는다.
7. POST /finance/journal-tools는 템플릿 저장/조회·OCR 추출/검토 DTO를 action별 제공하고 가져오기 매핑은 journal-entry target에 연결한다. OCR은 C 송신만, 업체 고지·주민번호/계좌 선마스킹이 선행한다. 실행되지 않은 외부 기능은 부분/차단이며 F 전체 완료를 선언하지 않는다.

## 공통 수용 경계
v2 쓰기는 defineRoute → app.begin_request → 서버 권한 + RLS → 같은 PG 트랜잭션의 DML·감사·변경 신호다. 모든 쓰기에 Idempotency-Key, strict Zod, 회사/지점·행 소유자 검증을 둔다.
회사 UUID·지점·역할·승인자·금액/수량·상태를 클라이언트 주장만으로 신뢰하지 않는다. HQ/ALL·회사 코드·쉼표/%2C 목록은 UUID 자리에 허용하지 않는다.
같은 키/같은 본문은 같은 결과, 같은 키/다른 본문은 409, 다른 키 동시 요청도 업무 중복 0이다. 조회 실패·timeout·예외 때 성공 처리 금지. 실패 시 업무행·멱등 성공 기록·신호가 남지 않는다.
빈 값/null/공백/대소문자/인코딩/중복/0·음수·상한·경계일·권한 밖 회사/지점·탈퇴/만료 소속·점검 계정·동시 요청을 시험한다. KST 헬퍼와 정확한 정수/십진 연산을 쓴다.
비밀값은 서버 환경변수만, 응답은 명시적 허용 열만이다. 암호문·해시·토큰·전화·이메일·주민번호·계좌·주소를 로그·오류·REPORT·URL·CSV에 노출하지 않는다.
외부 호출은 C의 공용 송신 함수만 쓴다. 허용 호스트·개인정보 최소화/마스킹·항목명 감사·오류 보고 본문/쿠키/인증 제거를 관통 시험한다. 바이너리 원문은 자동 마스킹된 것으로 간주하지 않는다.
C 공통 송신·공개 인증·응답 열·RLS의 결함은 실패 입력·파일:줄·제출안으로 인계한다. 미합류 상태를 우회하거나 전체 통과로 보고하지 않는다.

## 완료 판정 명령과 보고
첫 실행은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_f_journal.test.ts 이다. 실패 원인·명령·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다.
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
- 범용 쓰기 차단으로 깨진 `pgr3_5_flow:65,94`·`pgr3_5_registry:90`·`pgr3_6_flow:80`·`pgr3_6_security:27,43,52`·`pgr3_6_registry:86` 를 "범용 405 + 부수효과 0 + 전용 경로로 같은 흐름"으로 전환.
- `w4_f_bank_budget.test.ts:128` toBeDefined 를 구체 값 단언으로. 은행·예산·세무·자산 시험에 중복 수집, 대사 매칭·취소, 예산 초과 동시 지출, 자산 상각 중복을 추가.
- 계약 2.8 의 역분개 UNIQUE·기간 경합 SQL 을 `db/migrations/0036_w4_finance.sql` 로 실제 적용하고 `registry.ts` 에 journal-entry target 등록. 0034·0035 는 다른 레인 것이니 번호를 겹치지 마라.
