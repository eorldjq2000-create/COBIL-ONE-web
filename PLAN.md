---
intent: "A-S"
risk: high
bundle: "결재선·양식·원문 버전과 최종 업무 확정을 함께 고정해야 승인 표시만 바뀌거나 다른 문서가 확정되는 오류를 막는다."
owns:
  - "tests/pg/w4_p_http.test.ts"
  - "tests/pg/w4_p_approval.test.ts"
  - "tests/pg/fixtures/w4_p_db.ts"
  - "src/app/api/v2/purchasing/orders/[id]/submit/route.ts"
  - "src/server/purchasing/order.ts"
  - "src/server/purchasing/approval.ts"
  - "src/server/inventory/approval.ts"
  - "src/server/purchasing/**"
  - "src/server/inventory/**"
  - "tests/pg/pgr7_*.test.ts"
  - "tests/pg/pgr3_7_*.test.ts"
  - "tests/pg/sensitive_columns_registry.test.ts"
  - "tests/pg/w4_a_*.test.ts"
  - "src/server/resources/domains/hr_approval_appr.ts"
  - "src/server/engines/approval/act.ts"
  - "src/server/engines/approval/decision.ts"
  - "src/server/engines/approval/helpers.ts"
  - "src/server/engines/approval/inbox.ts"
  - "src/server/engines/approval/submit.ts"
  - "src/server/engines/approval/types.ts"
  - "src/server/engines/approval/approval.test.ts"
  - "src/app/api/v2/engines/approval/submit/route.ts"
  - "src/app/api/v2/engines/approval/inbox/route.ts"
  - "src/app/api/v2/engines/approval/act/route.ts"
  - "src/app/api/v2/engines/approval/forms/route.ts"
  - "src/app/api/v2/engines/approval/forms/[id]/route.ts"
  - "src/app/api/v2/engines/approval/definitions/route.ts"
  - "src/server/engines/approval/form.ts"
  - "src/server/engines/approval/snapshot.ts"
  - "src/server/engines/approval/definition.ts"
  - "src/server/engines/approval/delegation.ts"
  - "src/server/engines/approval/completion.ts"
  - "src/server/engines/approval/documentAccess.ts"
  - "src/server/engines/approval/schema.ts"
  - "tests/pg/w4_a_http.test.ts"
  - "tests/pg/w4_a_atomicity.test.ts"
  - "tests/pg/w4_a_rules.test.ts"
  - "tests/pg/w4_a_delegation.test.ts"
  - "tests/pg/w4_a_forms.test.ts"
  - "tests/pg/w4_a_scope.test.ts"
  - "tests/pg/fixtures/w4_a_api.ts"
  - "tests/pg/fixtures/w4_a_db.ts"
  - "REPORT_W4_A-S.md"
owns_source: "2026-11-09 A:/lanes/pgr2int HEAD dcc1b47393e1ae55e35410516efe63e6abfbbfc0. git -C A:/lanes/pgr2int ls-files src/server/resources/domains/hr_approval_appr.ts src/server/engines/approval src/app/api/v2/engines/approval 및 rg -n -e 'processActDecision' -e 'amount_krw' src/server/engines/approval/act.ts src/server/engines/approval/submit.ts 실행으로 기존 submit/inbox/act와 금액 입력 소비를 확인했다. Get-Content로 hr_approval_appr.ts, submit.ts, act.ts, decision.ts, types.ts와 pgr7_approval_generic.test.ts를 읽었다. form/snapshot/definition/delegation/completion/documentAccess/schema 모듈, forms/definitions route, w4_a 시험과 fixture, REPORT는 새 제안 경로다."
verify: "npx.cmd tsc --noEmit -p . && npx.cmd vitest run --configLoader native src/server/engines/approval && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts w4_a_ && npx.cmd vitest run --configLoader native -c vitest.pg.config.mts pgr7_approval pgr3_7_approval pgr8_r3_workflows && node scripts/check_i18n.js && node scripts/harness/kst-guard.mjs && node scripts/harness/client-secret-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/firebase-ratchet.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/audit-guard.mjs && npm.cmd run harness && npm.cmd audit --omit=dev --json"
attempt: 4
prior_failure:
  - "합류 보정 후 PG 2건: 발주 결재 상신 500 — purchasing/order.ts:49 가 submitApproval 에 req 없이 as any ctx 를 넘김(submit.ts:14 ctx.req.headers TypeError). 그 뒤 409 3건(금액·정의·결재자) 가려져 있음."
  - "검수(11-09 저녁): 다른 묶음 대기를 *_REQUIRED 503 으로 막아 둔 채 끝남 — 통합 브랜치 병합 뒤 실제 연결 필요. 기존 시험 회귀 다수."
  - "코덱스가 사용 한도로 세 번 중단(00:48·01:15·06:14). 작업물은 wip 커밋에 누적. 최종 검증 전."
open:
  - "C가 양식/스냅샷/원문 연결 SQL·RLS·권한·등록·공용 문서/자원 우회 차단을 직렬 반영해야 한다. 공유 registry/types와 마이그레이션은 소유하지 않고 REPORT에 SQL·정의를 제출한다."
  - "I의 실사 CFO 2차 승인과 P의 발주 발행을 동일 client 완료 함수로 인계받는다. F/H 등 나머지 원문 종류는 해당 소유자 합류 전 차단하며 결재만 APPROVED로 만들지 않는다."
  - "기존 GENERIC_DOC 가상 원문 시험과 새 실제 원문 검사의 호환 범위는 기존 시험 담당자/C와 인계가 필요하다. 실제 PG/인증 및 partners-recruiting 외부 소비자는 미확인이다."
---

## 실행 범위와 고정 규칙
결재 서버 계약 초안이다. 이번 작업은 문서 작성뿐이며 아래 verify·HTTP·PG 시험은 후속 구현자가 수행한다.
읽기 조사 기준은 위 HEAD이며 구현은 별도 레인 루트에서만 한다. 포그라운드로만 실행하고 하위 에이전트 금지다.
커밋·push·배포·미리보기 배포 금지. UTF-8 BOM 없이 파일당 200줄 이하로 분리한다.
단언 삭제·압축·완화 금지, 기준선·예외 목록 완화 금지. 설계 문서 읽지 마라. 필요한 사실은 본문에 직접 적었다.
A:/lanes/_K_RULES.md 및 저장소 AGENTS.md·.agents/AGENTS.md·.agents/rules/common-security.md §12를 읽고 따른다.
_K_RULES의 화면 레인용 서버 수정 금지에서 이번 지시로 허용하는 범위는 위 owns뿐이다. 공용 v2·UI·공유 파일은 읽기 전용이다.
owns 밖 추가·수정·삭제 금지. 추가 분리는 소유권 재고정 후 진행한다. 시작·종료 git status --short와 git diff --name-only를 보고한다.
기존 slotManifest.generated.ts 변경 보존. 새 의존성·Firebase 호환/이중 원장·옛 API 폴백·기본 승인선/금액으로 누락 덮기 금지.
DB 구현 전에 C:/Users/cs376/.agents/skills/supabase-postgres-best-practices/SKILL.md와 C:/Users/cs376/.agents/skills/security-best-practices/SKILL.md를 읽는다.
Supabase Auth/Storage/RLS 연계 시 C:/Users/cs376/.agents/skills/supabase/SKILL.md도 읽는다. 표준 Postgres와 단일 RLS를 유지하고 전용 기능은 REPORT에 명시한다.

## 필요한 사실과 소유 경계
- 기존 /api/v2/engines/approval/submit,inbox,act와 submitApproval/actApproval/processActDecision을 재사용한다. 새 결재 엔진으로 병행 구현하지 않는다.
- 현재 submit은 입력 document_type/document_id/amount_krw로 결재선을 찾고 조직·금액 스냅샷을 만든다. 업무 원문/서버 계산 금액을 대조한다는 증거가 아니다.
- act는 인스턴스 advisory lock과 행 잠금·expected_version 검사를 사용한다. decision의 마지막 처리는 approval_instance를 APPROVED로 바꾸며 원 업무 완료 연계는 추가해야 한다.
- 정의는 version_no별 새 행이며 진행 중 조직/조건 스냅샷은 숨김 열이다. approval-step-instances·approval-actions는 범용 읽기 전용이고 actions는 추가 전용이다.
- 기존 pgr7_approval_generic.test.ts는 GENERIC_DOC와 임의 document_id로 범용 상태 우회 차단을 시험한다. 새 원문 검증 때문에 깨지면 담당자에게 실제 원문 fixture로 동등 이상 단언 전환을 요청한다.
- C 단독: db/migrations·자원/문서 registry/types/redact/sql·도메인 aggregator/fields·공용 d/r route·locale·메뉴·래칫·auth/authz·파일/outbound.
- REPORT C 제출 절에 양식/정의/스냅샷·원문 버전 연결 SQL·제약/인덱스/RLS·권한·공용 검사 hook과 등록 정의를 제출한다. 공유 파일이나 마이그레이션 번호는 소유하지 않는다.
- completion.ts는 결재 업무의 허용 원문 종류별 완료 호출만 맡는다. 전사 공용 registry를 새로 만들거나 다른 업무 파일을 고치지 않는다. 공용 타입 변경은 C에 제출한다.
- 완료 함수 계약은 검증된 ctx.client,회사/지점,기안자/행위자,원문 종류/UUID/버전,최종 인스턴스/행위 UUID,동일 작업키다. 업무 결과는 해당 I/P/F/H 함수가 반환한다.

## 할 일 1번 — 실패하는 시험 먼저(HTTP+PG)
1. 첫 명령은 npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_a_http.test.ts 이다. 먼저 시험을 작성해 실제 v2 route/defineRoute와 실제 PG로 결함을 재현한다.
2. 발주 금액보다 낮은 amount_krw·타사/없는 원문·다른 지점·기안 권한 없음으로 상신하면 거부되고 인스턴스/단계/행위/감사/신호 DML 0임을 재조회한다.
3. P 발주 또는 I 실사 실제 원문을 상신→최종 승인한다. 업무 완료 함수 실패 주입 시 결재 상태·단계·행위·업무 상태/원장·감사/신호가 모두 롤백되어 재시도 가능해야 한다.
4. 같은 키 재시도/동시 최종 승인에서 업무 확정 한 번, 다른 키의 같은 원문 상신 중복 0, 같은 키 다른 본문 409를 HTTP+PG로 확인한다.
5. 순차/병렬 ALL·ANY·QUORUM의 경계, 위임 만료/회수/순환, 자기 승인·조직 밖 대결, 승인/반려/회수 경합과 stale version을 시험한다.
6. 상신 후 정의/금액/양식/첨부 원문 변경, 첨부 미완료/타사 파일, 서명 재사용, 시스템/점검 계정 권한 밖 행위가 승인으로 통과하지 않음을 단언한다.
7. 빈 값/null/공백/대소문자/%2C·쉼표 UUID/중복 단계·승인자, 음수/소수/초과 금액·KST 기한 경계·권한/조회 timeout을 시험한다.
8. 기존 범용 PATCH/transition 차단과 승인 후 불변 시험을 유지한다. 컴파일/없는 파일/DB 접속 실패를 의도한 실패로 세지 않고 명령·원인·exit code·Test Files/Tests 원문을 REPORT 첫 절에 남긴다.

## 할 일 2번 — 정의·양식·상신·행위
1. strict zod로 문서 종류/UUID/금액/행위/버전·양식 입력을 검증한다. 회사/지점·활성 역할은 서버 재조회와 RLS 양쪽으로 확인하며 클라이언트 역할/기안자/금액을 신뢰하지 않는다.
2. 상신은 원문을 먼저 잠가 소유·기안 권한·편집 상태·서버 금액/통화·첨부/서명을 검증한다. 입력 amount_krw는 비교용으로만 사용하고 불일치 시 거부한다.
3. 정의와 단계/양식을 한 번에 새 버전으로 생성한다. 조건은 허용 DSL만 평가하고 임의 코드 실행 금지다. 비어 있는 승인자·정의 없음·과반수 초과·잘못된 조직 조건은 상신 실패다.
4. 금액/조직 조건과 결재선·양식 버전·원문 버전·첨부 식별을 스냅샷으로 고정한다. 진행 중 정의/양식 변경으로 과거 결재선을 바꾸지 않는다. 제출 전 조회 실패를 기본 승인선으로 바꾸지 않는다.
5. 양식은 허용 열·타입/길이·필수값을 검증하고 원문/첨부는 C의 AVAILABLE·소유권 경계로 연결한다. 서명/동의 증거는 행위자·버전·시각에 결속해 다른 문서 재사용을 막는다.
6. 상신 중복은 원문 종류/UUID/버전의 유일성 제약과 일정한 잠금 순서로 막는다. 없는 인스턴스를 SELECT FOR UPDATE 한 것만으로 동시 생성이 막혔다고 보지 않는다.
7. 순차는 현재 단계만, 병렬 ALL은 전원, ANY는 한 명, QUORUM은 검증된 정족수 도달 때만 다음 단계로 진행한다. 같은 사람이 여러 행으로 정족수를 채우지 못한다.
8. 기안자 자기 승인·CFO 2차 승인 분리·역할 순위·현재 활성 소속을 검사한다. 시스템/점검 계정과 관리자도 승인 규칙을 자동 우회하지 않는다.
9. 위임은 유효기간·회사/지점·resource_filter·대결 허용·위임 회수·순환을 행위 직전에 검증하고 원 승인자/대결자를 구분해 남긴다. 권한 조회 실패면 승인 0이다.
10. 반려/회수/승인 경합은 인스턴스/원문 잠금과 row_version으로 직렬화한다. 회수는 현재 정책대로 승인된 단계가 없을 때 기안자만 허용하고 반려/회수 뒤 원 업무 확정은 0이다.
11. inbox/상세는 본인 배정/허용 참조자와 회사/지점 범위만 보여준다. 조직·조건 스냅샷·서명/첨부 원문은 필요한 권한의 허용 DTO로만 제공하고 목록에 섞지 않는다.

## 할 일 3번 — 원 업무 확정과 우회 차단
1. 최종 승인 트랜잭션에서 원문 버전/동결·서버 금액/업무 선행 조건을 재검사하고 completion.ts가 허용된 업무 함수를 같은 ctx.client로 호출한다. 승인만 표시하고 나중에 확정하는 흐름 금지다.
2. P는 purchasing/approval.ts로 발주 ISSUED, I는 inventory/approval.ts로 CFO 2차 승인된 실사 조정/수불을 처리한다. 실제 상태명·원장 결과·멱등 키를 HTTP/PG로 대조한다.
3. A는 업무 테이블 SQL을 복사하지 않는다. 업무 함수는 별도 pool·COMMIT·내부 HTTP를 열지 않고 결재 증거·원문 종류/버전/행위자를 재확인한다. 잠금 순서는 원문→인스턴스→업무행으로 맞춘다.
4. 실패하면 최종 결재 단계/행위·인스턴스·업무 상태·원장·감사·신호를 전부 롤백한다. 재시도는 같은 작업키를 유지하고 승인 증거를 여러 문서에 쓸 수 없다.
5. 원문 수정은 진행 중 금지하거나 회수/반려 후 새 버전 상신으로만 허용한다. 과거 승인 스냅샷/서명/첨부를 새 버전에 승계해 자동 확정하지 않는다.
6. 미등록·미합류 문서 종류는 상신/최종 확정을 막고 구체적인 복구 코드로 응답한다. F/H 등 완료 함수 부재를 no-op 성공으로 처리하지 않는다.
7. generic /r 상태 PATCH/transition/cancel·/d confirm·가져오기로 승인/양식/원문 동결 검사를 우회하지 못하게 C와 원문 소유자에게 실패 시험·검사 정의를 제출한다. 합류 전 해당 흐름은 차단이다.
8. append-only 행위는 수정/삭제하지 않는다. 업무 실패 전 시도 흔적이 필요하면 값 없는 별도 실패 이벤트 정책을 C에 제출하며 성공 감사/신호를 트랜잭션 밖에 남기지 않는다.

## 보안·호출부·인계
1. 비밀값은 서버 환경변수로만 읽고 개인정보·암호문·해시·토큰·서명/원문·코멘트 값은 로그/감사/오류/REPORT에 금지다. 감사는 행위/식별자/상태·필드 키만 사용한다.
2. 응답은 허용 열·redactRow로 제한한다. 오류에는 내부 SQL/스택/경로가 없고 오류 보고는 sendDefaultPii=false와 본문/쿠키/인증 헤더 제거다.
3. 알림/메일 등 외부 송신은 커밋된 outbox와 src/server/outbound 공용 함수만 사용한다. 허용 호스트·개인정보 최소화·송신 감사 실패 시 전송하지 않으며 개별 fetch 금지다.
4. export/DTO/스키마/자원명·submit/inbox/act 호출부를 rg -n으로 src apps scripts tests packages 전수 추적한다. 기존 GENERIC_DOC 시험 등 소유 밖 실패는 담당자와 실제 원문 행동 시험으로 전환한다.
5. 호출부/시험의 승인·우회 차단 단언을 삭제/약화하거나 SDK 메서드 존재 분기로 목만 통과시키지 않는다. partners-recruiting 등 외부 저장소 미확인은 따로 남긴다.
6. A-U에는 endpoint·허용 DTO/입력·정의/원문 버전·멱등·상태/복구·w4.a 번역 키/4개 언어 값을 제출한다. UI·locale는 수정하지 않는다. 웹 수용 조건은 web-interface-guidelines·design-review를 인계한다.

## 완료 판정 명령과 보고
verify는 구현 레인 루트 cmd.exe /d /c에서 순서대로 포그라운드 실행한다. 무거운 PG/빌드는 전체 레인 합계 동시 2개 이하다.
공유 시험 설정/fixture는 읽기 전용으로 사용하고 w4_a fixture만 추가한다. PG/인증 부재와 필수 SKIP은 성공이 아니다.
npm.cmd audit --omit=dev --json 시작/종료 결과와 raw exit code를 비교한다. moderate 13·high 0·critical 0 또는 더 낮은 시작값보다 증가/조회 실패면 실패다.
마지막 audit의 기존 취약점 비영 exit와 비교 판정은 구분한다. audit-guard·harness 통과도 필요하며 예외/기준선을 늘리지 않는다.
REPORT에 변경 파일·명령/exit code·Test Files/Tests/skip·HTTP/PG 전후·호출부·상태표·C SQL/정의·I/P/F/H 합류/차단과 실패 원문 보존을 적는다.
양식→상신→순차/병렬→대결→반려/회수/승인→원 업무 확정까지 실제 PG 증거가 있어야 해당 흐름 통과다. 서버 부분 통과는 UI 4개 연결·옛 route 8개 삭제 완료가 아니다.
서버 연결 이정표는 클로드 주관 security-audit run-1~3 순차 완료와 각 회차 두 검증기 통과 증거가 모두 있어야 최종 승인한다.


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
- `completion.ts:19-26` requireApprovalIntegration 의 무조건 503 을 없애고, 통합 브랜치에 들어온 P-S 구매·I-S 재고의 확정 함수로 PURCHASE_ORDER·STOCKTAKE 를 실제 연결. 상신→최종 승인→원 업무 확정·롤백·동시 승인 PG 시험 추가.
- 깨진 pgr7_approval_* 7파일, pgr3_7_flow/registry, sensitive_columns_registry:107(approver_rule 등록)을 실제 원문 픽스처로 전환.
- `w4_a_scope.test.ts:116-119` 기대값 변경에 계약 근거 줄을 붙이거나 원래 값으로 되돌린다.

## 보정 (attempt 4) — 이 절만 하면 된다. 원인은 클로드가 확정했다(실행 재현)
**결재 엔진(src/server/engines/approval/**)은 한 줄도 바꾸지 마라.** 엔진을 느슨하게 하는 것(예: `ctx.req?.headers`)·가짜 `new Request()` 생성·req 만 6번째 인자로 추가·submitOrder 가 approval_instance 를 직접 INSERT — 넷 다 금지(검토해서 버린 안).
1. `src/server/purchasing/order.ts:6-12,49-58`: 시그니처를 `submitOrder(ctx: RouteContext<OrderSubmitInput>, orderId: string)` 로 바꾸고 client·companyId·input 은 ctx 에서 꺼낸다. 엔진 호출은 `submitApproval({ ...ctx, input: { document_type: 'PURCHASE_ORDER', document_id: orderId, amount_krw: String(order.total_amount_krw) } })` — `as any` 삭제(tsc 가 계약을 검사하게). cancelOrder 는 그대로.
2. `src/app/api/v2/purchasing/orders/[id]/submit/route.ts:11-12`: `handler: (ctx) => submitOrder(ctx, ctx.params.id)`.
3. `tests/pg/fixtures/w4_p_db.ts:90-107`: (a) 결재 정의 document_type 을 'PURCHASE_ORDER' 로, condition_snapshot 을 `{"schema_version":1,"condition":{},"form":{"fields":[],"signature_required":false}}` 로 (b) 결재자 멤버를 새로 만든다 — member ACTIVE + membership ACTIVE(valid_from CURRENT_DATE) + permission_grant approve/approval_instance/COMPANY(pgr3_0 픽스처의 멤버 생성 방식과 같게) (c) step approver_rule.member_id 를 그 멤버로(기안자 memberA 가 결재자면 APPROVERS_INVALID).
4. 시험 발주 헤더 금액을 행 합계와 일치: `w4_p_approval.test.ts:24-25` supply 100000 / tax 10000 / total 110000, `w4_p_http.test.ts:97-98` supply 10000 / tax 1000 / total 11000. **다른 단언은 바꾸지 마라.**
5. 지켜야 할 단언(바뀌면 실패): approval :42 상신 200, :44 approval_instance_id 존재, :48-50 상신 직후 processApprovedOrder throw(상신이 발주를 확정하면 안 됨), :63-70 승인 후 ISSUED, :97 입고 있는 발주 취소 409 / http :110-111 상신 200, :114-115 상신 뒤 cancelOrder(row_version 1) 200 'CANCELLED'(상신이 발주 행을 UPDATE 하면 안 됨 — touch_audit 이 row_version 을 올린다) / 같은 파일 나머지 #1·2·3·5·6 유지.
6. 검증(Postgres 확인 후 포그라운드): `npx vitest run -c vitest.pg.config.mts tests/pg/w4_p_approval.test.ts tests/pg/w4_p_http.test.ts` → w4_p_ 6파일 → w4_a_ → pgr7_approval → `npx tsc --noEmit` → PG 전체 → 단위 전체. 요약 줄 원문을 REPORT 에. 커밋하지 마라.
