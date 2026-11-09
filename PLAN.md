---
intent: "W4 실물·장부 H-S — 인사·급여·채용의 v2 서버·상태 전이·HTTP/PG 수용 계약을 고정한다."
risk: high
bundle: "근무조를 생산에 선제공하고 인사·급여·채용의 제한 principal과 민감 자료 경계를 함께 고정해야 권한 확장과 개인정보 노출을 막을 수 있다."
owns:
  - "tests/pg/w4_h_*.test.ts"
  - "src/server/engines/attendance/calc.ts"
  - "src/server/engines/attendance/calcEvents.ts"
  - "src/server/engines/attendance/calcLeave.ts"
  - "src/server/engines/attendance/calcTime.ts"
  - "src/server/engines/attendance/load.ts"
  - "src/server/engines/attendance/run.ts"
  - "src/server/engines/attendance/schema.ts"
  - "src/server/engines/attendance/types.ts"
  - "src/server/engines/attendance/write.ts"
  - "src/server/engines/payroll/access.ts"
  - "src/server/engines/payroll/calc.ts"
  - "src/server/engines/payroll/calcIncomeTax.ts"
  - "src/server/engines/payroll/calcInsurance.ts"
  - "src/server/engines/payroll/load.ts"
  - "src/server/engines/payroll/rates2026.ts"
  - "src/server/engines/payroll/read.ts"
  - "src/server/engines/payroll/run.ts"
  - "src/server/engines/payroll/schema.ts"
  - "src/server/engines/payroll/tables/incomeTax2026.json"
  - "src/server/engines/withholding/calcFiling.ts"
  - "src/server/engines/withholding/calcYearEnd.ts"
  - "src/server/engines/withholding/calcYearEndParts.ts"
  - "src/server/engines/withholding/dbHelpers.ts"
  - "src/server/engines/withholding/types.ts"
  - "src/app/api/v2/engines/attendance/leave-balances/route.ts"
  - "src/app/api/v2/engines/attendance/route.ts"
  - "src/app/api/v2/engines/attendance/run/route.ts"
  - "src/app/api/v2/engines/payroll/[id]/route.ts"
  - "src/app/api/v2/engines/payroll/run/route.ts"
  - "src/app/api/v2/engines/withholding/filing/[id]/route.ts"
  - "src/app/api/v2/engines/withholding/filing/route.ts"
  - "src/app/api/v2/engines/withholding/filing/run/route.ts"
  - "src/app/api/v2/engines/withholding/year-end/[id]/route.ts"
  - "src/app/api/v2/engines/withholding/year-end/route.ts"
  - "src/app/api/v2/engines/withholding/year-end/run/route.ts"
  - "src/server/resources/domains/hr_approval_hr1.ts"
  - "src/server/resources/domains/hr_approval_hr2.ts"
  - "src/server/resources/domains/hr_approval_hr3.ts"
  - "src/server/resources/domains/hr_approval_shift.ts"
  - "src/server/resources/domains/bank_budget_payroll_insurance.ts"
  - "src/server/resources/domains/bank_budget_payroll_payroll.ts"
  - "src/server/hr/w4/schema.ts"
  - "src/server/hr/w4/shifts.ts"
  - "src/server/hr/w4/shiftCapacity.ts"
  - "src/server/hr/w4/employee.ts"
  - "src/server/hr/w4/contracts.ts"
  - "src/server/hr/w4/evaluation.ts"
  - "src/server/hr/w4/payrollActions.ts"
  - "src/server/hr/w4/insuranceFiling.ts"
  - "src/server/hr/w4/withholdingFiling.ts"
  - "src/server/hr/w4/recruitingToken.ts"
  - "src/server/hr/w4/recruitingPublic.ts"
  - "src/server/hr/w4/recruitingActions.ts"
  - "src/server/hr/w4/sensitiveFiles.ts"
  - "src/server/hr/w4/hr.test.ts"
  - "src/server/import/targets/employee.ts"
  - "src/app/api/v2/hr/shifts/route.ts"
  - "src/app/api/v2/hr/shift-capacity/route.ts"
  - "src/app/api/v2/hr/employees/route.ts"
  - "src/app/api/v2/hr/contracts/route.ts"
  - "src/app/api/v2/hr/evaluation/route.ts"
  - "src/app/api/v2/hr/insurance/route.ts"
  - "src/app/api/v2/hr/payroll-actions/route.ts"
  - "src/app/api/v2/hr/withholding-actions/route.ts"
  - "src/app/api/v2/recruiting/public/[token]/route.ts"
  - "src/app/api/v2/recruiting/public/[token]/upload-intent/route.ts"
  - "src/app/api/v2/recruiting/public/[token]/submit/route.ts"
  - "src/app/api/v2/recruiting/applications/[id]/hire/route.ts"
  - "src/app/api/v2/recruiting/applications/[id]/download/route.ts"
  - "tests/pg/fixtures/w4_h_env.ts"
  - "tests/pg/fixtures/w4_h_seed.ts"
  - "tests/pg/w4_h_shifts.test.ts"
  - "tests/pg/w4_h_payroll.test.ts"
  - "tests/pg/w4_h_recruiting.test.ts"
  - "tests/pg/w4_h_sensitive.test.ts"
  - "tests/pg/w4_h_people.test.ts"
  - "REPORT_W4_H-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. 실행한 git -C A:/lanes/pgr2int ls-files src/server/finance src/server/engines src/server/resources/domains src/app/api/v2 tests/pg/fixtures scripts/harness 및 rg -n -l -e shift-patterns -e shift-assignments -e shift_pattern_id src apps scripts tests packages 와 rg -n -l -e payroll_run_id -e job-postings -e applications src apps scripts tests packages 로 근무조/급여/채용 소비자를 확인했다. Get-Content로 hr_approval_shift.ts, hr_approval_hr2.ts, attendance/load.ts, payroll/run.ts를 읽었다. hr/w4 모듈과 추가 route, employee.ts target, w4 시험/보고서는 신규 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/hr/w4 src/server/engines/attendance src/server/engines/payroll src/server/engines/withholding && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness"
attempt: 3
prior_failure:
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 사용 한도로 두 번 중단(01:16·06:14). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "N용 근무조 계약을 급여/채용 전체 완료보다 먼저 동결·시험·인계한다. 능력 버전/휴일 규칙 또는 C SQL 미합류면 N의 의존 흐름도 차단이다."
  - "C의 제한 공개 principal·파일/RLS/동의·초대, B 좌석, A 결재, F 급여 전표 합류가 필요하다. partners-recruiting 저장소 접근/호환성과 실제 PG·신고 제공업체 연결은 미확인이다."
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
Get-Content 확인: hr_approval_shift.ts는 shift-patterns(code,name,start_time,end_time,break_minutes)와 shift-assignments(employee_id,shift_pattern_id,work_date,notes)를 정의한다.
attendance/load.ts는 shift_assignment와 활성 shift_pattern을 결합해 KST 전후 일을 읽는다. payroll/run.ts는 DRAFT 입력으로 실제 결과/행/합계를 쓰고 CALCULATED로 바꾼다. 계산 존재와 확정/지급 완료를 구분한다.
hr_approval_hr2.ts의 candidates는 암호문 필수·readOnly·MFA, applications의 실제 상태는 APPLIED → SCREENING → INTERVIEW → OFFERED → HIRED/REJECTED/WITHDRAWN이다. 별도 stage 열을 만들지 않는다.
H는 근무조 정의를 단독 소유하고 N은 읽기만 한다. C의 소속/초대·RLS/공개 인증·파일, B의 좌석/권리, A의 결재 완료, F의 급여 전표/마감 계약을 소비한다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG, 근무조 최우선)
1. w4_h_shifts.test.ts를 가장 먼저 작성해 패턴/편성 저장 → /hr/shift-capacity → N용 같은 client 함수로 일치하는 결과를 확인한다. 한 명의 22:00~06:00·휴게 60분 편성은 시작 근무일 기준 순가용 420분이다.
2. 같은 시험에서 회사/지점 밖 직원/패턴·편성 중복·겹침·취소 패턴·음수/초과 휴게·기간 역전·동시 일정 변경을 거부하고 PG 중복/반쪽 편성 0을 단언한다. 통과한 인터페이스를 N에 먼저 인계한다.
3. w4_h_payroll.test.ts: 근태/휴가 승인 → 급여 계산 → 확정 → 지급 → F 전표/마감 재조회를 관통하고 동시 확정·재전송·마감월 정정·두 번째 직원 실패 때 결과/전표/감사/신호 원자성을 단언한다.
4. w4_h_recruiting.test.ts: 공개 링크/회사 코드 서버 해석·동의·이력서 intent/complete·지원 → 채용 상태 → 사원 전환을 실제 HTTP+PG로 검증한다. 만료/철회/변조/타 공고·중복 지원/동시 채용·다른 회사 파일을 거부한다.
5. w4_h_sensitive.test.ts: AAL1·권한 없음·타 지점·점검 계정의 급여/지원서/다운로드 거부, AAL2 허용 열·반출 감사 1회·원문/암호문/토큰 로그 0을 단언한다.
6. w4_h_people.test.ts: 사원 가져오기·초대 좌석 초과·근로계약 필드/서명/첨부·MBO 가중치/평가·보험/원천세/연말정산 파일 확정/취소를 시험한다. 미지원 입력을 버리고 성공시키지 않는다.

## 할 일 2번 — N 근무조 인터페이스 선제공
1. POST /api/v2/hr/shifts는 action·패턴/편성 UUID·row_version·패턴/편성 입력을 strict 분리해 원자 저장한다. employee/branch/pattern의 유효성을 서버+RLS로 검사한다.
2. GET /api/v2/hr/shift-capacity의 입력은 starts_on·ends_on·shift_pattern_id(단일 UUID, 선택)이고 회사/지점은 검증된 요청 문맥에서 온다. 범위 상한은 366일이며 모든 날짜는 KST 근무일이다.
3. 응답은 items:[{shift_pattern_id,work_date,start_time,end_time,break_minutes,available_minutes,assignment_count,version}]이다. 직원 UUID/성명/notes·급여/주민번호/연락처는 반환하지 않는다.
4. available_minutes는 해당 날짜의 유효 편성별 순근무분 합계, assignment_count는 유효 편성 수다. 야간은 종료 다음 날, 휴게는 순분에서 차감한다. 중복/겹친 편성은 합산 전 거부한다.
5. 휴일/휴가·설비 능력과의 결합 규칙, 시간 같은 24시간 조의 허용 여부를 명시한다. 시간 같은 조는 명시 지원 전 거부한다. 편성 없음은 검증된 빈 items이며 조회 실패와 구분한다.
6. shiftCapacity.ts는 readShiftCapacity(client, {companyId,branchId,starts_on,ends_on,shift_pattern_id?})를 export하고 위 items DTO를 반환한다. 일정 행/패턴 잠금 또는 일관된 스냅샷 버전으로 CRP 저장 전 변경을 감지한다.
7. version의 구성/비교를 N과 고정한다. 400 입력 오류·403 범위/권한·404 패턴 부재·409 편성/버전 충돌·500 조회 실패를 구분하며 N이 8시간/0분으로 폴백하지 않게 한다.
8. 기존 두 자원의 공개 열/이름은 유지한다. is_holiday 등 필요한 보강 열·유일성/기간 겹침 SQL·resource_type 변경은 C에 제출하고 합류 후 HTTP+PG로 인계한다.

## 할 일 3번 — 인사·급여·채용·반출
1. /hr/employees·contracts·evaluation은 사원/조직/급여설정·계약 유형/실제 입력/서명·MBO 항목/가중치/평가 전이를 검증한다. employee.ts 가져오기는 같은 서비스로 매핑/행 오류·전체 롤백을 처리하고 C에 target 등록을 제출한다.
2. 초대/소속/권한 부여는 C API, 좌석 검사는 B를 소비한다. H가 member/role·공용 초대·구독 정의를 직접 고치거나 일반 HR 권한을 급여 권한으로 확대하지 않는다.
3. 기존 attendance/payroll/withholding 계산·세율 벡터/parity를 재사용한다. /hr/payroll-actions는 계산/확정/지급/정정, /hr/insurance·withholding-actions는 신고 배치·공제/증빙·서식 생성/확정/제출·대사 action을 strict 분리한다.
4. 급여 결과/보험 원장/퇴직금·연말정산 readOnly를 유지하고 승인/지급은 서버 전용 처리로 한다. F 전표·A 결재·마감 잠금과 같은 원천 UUID/멱등 키를 동결한다. 전표 실패 시 지급 완료를 남기지 않는다.
5. /recruiting/public/{token}은 회사/공고·허용 동작·만료/철회에 묶인 제한 principal만 쓴다. 회사 코드는 서버에서 공고와 함께 UUID로 해석하며 클라이언트 company/candidate/employee ID를 신뢰하지 않는다.
6. 공개 경로/레이트리밋·본문/파일 상한·동의 증거·암호화/보유기간·공개 파일 업로드 principal/RLS는 C에 제출한다. defineRoute의 Bearer 필수 인증을 목/서비스 역할/검사 생략으로 우회하지 않는다.
7. upload-intent는 공고별 허용 mime/크기·소유자만, submit은 AVAILABLE/owner/purpose 검증 후 candidate/application/파일 연결/동의·감사를 원자 기록한다. 원본 이름/파일/토큰을 응답·URL 로그에 남기지 않는다.
8. POST /recruiting/applications/{id}/hire는 적법한 채용 상태/권한·row_version·좌석을 재검사해 사원 전환을 1회 수행한다. 서류 다운로드는 MFA·범위 검증과 download_log를 연결하고 C 파일 경계를 소비한다.
9. 주민번호/계좌 입력은 서버 전용 암호화·환경키로만 처리하고 화면 닫기 후 비우기·업체 고지는 H-U 수용 조건으로 인계한다. 반출 CSV/신고 파일도 필요한 열만·접근권/기간/감사·임의 URL 금지를 강제한다.
10. partners-recruiting 등 동일 DB 외부 소비자의 공고/지원 상태·파일 principal 호환성을 확인한다. 접근 불가면 미확인으로 남기고 공개 채용 완료를 선언하지 않는다.

## 공통 수용 경계
v2 쓰기는 defineRoute → app.begin_request → 서버 권한 + RLS → 같은 PG 트랜잭션의 DML·감사·변경 신호다. 모든 쓰기에 Idempotency-Key, strict Zod, 회사/지점·행 소유자 검증을 둔다.
회사 UUID·지점·역할·승인자·금액/수량·상태를 클라이언트 주장만으로 신뢰하지 않는다. HQ/ALL·회사 코드·쉼표/%2C 목록은 UUID 자리에 허용하지 않는다.
같은 키/같은 본문은 같은 결과, 같은 키/다른 본문은 409, 다른 키 동시 요청도 업무 중복 0이다. 조회 실패·timeout·예외 때 성공 처리 금지. 실패 시 업무행·멱등 성공 기록·신호가 남지 않는다.
빈 값/null/공백/대소문자/인코딩/중복/0·음수·상한·경계일·권한 밖 회사/지점·탈퇴/만료 소속·점검 계정·동시 요청을 시험한다. KST 헬퍼와 정확한 정수/십진 연산을 쓴다.
비밀값은 서버 환경변수만, 응답은 명시적 허용 열만이다. 암호문·해시·토큰·전화·이메일·주민번호·계좌·주소를 로그·오류·REPORT·URL·CSV에 노출하지 않는다.
외부 호출은 C의 공용 송신 함수만 쓴다. 허용 호스트·개인정보 최소화/마스킹·항목명 감사·오류 보고 본문/쿠키/인증 제거를 관통 시험한다. 바이너리 원문은 자동 마스킹된 것으로 간주하지 않는다.
C 공통 송신·공개 인증·응답 열·RLS의 결함은 실패 입력·파일:줄·제출안으로 인계한다. 미합류 상태를 우회하거나 전체 통과로 보고하지 않는다.

## 완료 판정 명령과 보고
첫 실행은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_h_shifts.test.ts 이다. 실패 원인·명령·exit code·Test Files/Tests 원문을 REPORT 첫 절에 보존한다.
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
- `w4_h_people.test.ts:42,74` toBeDefined 를 구체 값 단언으로.
- 급여 확정·지급·전표(3-3/3-4)와 hire·download(3-8) 중 통합 브랜치 함수로 이제 연결 가능한 것을 구현하고 시험 1-3·1-4 를 성공 흐름으로.
- 주민번호·계좌는 평문 저장·응답·로그 금지 원칙만 확인해 REPORT 에 적는다(암호화 구현은 이 절 범위 밖).
