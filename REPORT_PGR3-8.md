# REPORT PGR3-8 — 그룹웨어·헬프데스크·A/S·렌탈·EHS (24·25·26·27·28절) 자원 등록

## 1. 수정 파일 (owns 대조: 전부 owns 안)
- `src/server/resources/domains/groupware_service.ts` (취합, `groupwareserviceResources`)
- `groupware_service_fields.ts` (열 타입 검증 조각)
- `groupware_service_board.ts` (24절 1/2: 게시판·일정·회의·쪽지·협업업무 9개)
- `groupware_service_doc_noti.ts` (24절 2/2: 전자문서함·알림·기기토큰 5개)
- `groupware_service_helpdesk.ts` (25절: 내부 헬프데스크 4개)
- `groupware_service_service.ts` (26절: 고객 A/S·보증 5개)
- `groupware_service_rental.ts` (27절: 렌탈 5개)
- `groupware_service_ehs.ts` (28절: 환경안전 5개)
- `tests/pg/pgr3_8_registry.test.ts` (ⓐ~ⓗ 등록 전수 검사)
- `tests/pg/pgr3_8_flow_gw.test.ts` (24·25절 대표 문서 및 보안 검증)
- `tests/pg/pgr3_8_flow_service.test.ts` (26·27·28절 대표 문서 및 보안 검증)
- `tests/pg/fixtures/pgr3_8_seed.ts` (시험 DB `cobil_pgtest_r8_<랜덤>` 초기화 및 부모 시드)
- `tests/pg/fixtures/pgr3_8_helper.ts` (API 호출 및 등록 도우미)
- `tests/pg/fixtures/pgr3_8_map.ts` (도메인 지도 테이블 및 간선 파싱)
- `_prod_batches/PGR3-8/COMMIT_MSG.txt`
- `REPORT_PGR3-8.md`
- owns 밖 수정 없음. (`PLAN.md` 는 작업 착수 전부터 변경 상태였으며 커밋에 포함하지 않음.)

## 2. 등록 자원 수 및 테이블 수
- 등록 자원 **33개 / 도메인 지도 24~28절 테이블 33개** (24절 14개, 25절 4개, 26절 5개, 27절 5개, 28절 5개).
- 빠뜨린 테이블 **0개** (시험의 제외 목록 상수 `EXCLUDED_TABLES = []` 검증 통과).
- index.ts 는 건드리지 않음 (9개 레인 충돌 방지를 위해 통합 계약이 import 취합 예정).

## 3. readOnly 로 둔 테이블 (9개)
| 테이블 | 근거 |
|---|---|
| `calendar_participant` | 규칙 ②: 상위 `calendar_event` 에 확정 상태(CONFIRMED)가 존재하는 하위 행 |
| `doc_version` | 규칙 ③: 전자문서 버전은 추가 전용 이력이며 R2 객체 연결 ("전자문서 버전은 추가 전용이며") |
| `helpdesk_comment` | 규칙 ②: 상위 `helpdesk_ticket` 에 확정 상태(CLOSED)가 존재하는 하위 행 |
| `helpdesk_assignment` | 규칙 ②·③: 상위 `helpdesk_ticket` 에 확정 상태(CLOSED)가 있고 배정 이력 성격 |
| `service_visit` | 규칙 ②: 상위 `service_ticket` 에 확정 상태(CLOSED)가 존재하는 하위 행 |
| `service_part_usage` | 규칙 ②·③: 상위 `service_ticket` 에 확정 상태(CLOSED)가 있고 재고 이동 연결 |
| `service_charge` | 규칙 ②: 상위 `service_ticket` 에 확정 상태(CLOSED)가 있고 금액·전표 연결 |
| `rental_invoice_link` | 규칙 ②: 상위 `rental_billing_schedule` 에 확정 상태(PAID)가 존재하는 하위 행 |
| `rental_deposit` | 규칙 ③: 보증금 수납·반환은 원장 연결 및 전표 연동 |

*`tax_unit_id` NOT NULL 인 테이블은 33개 중 0개 (규칙 ① 해당 없음).*

## 4. 도메인 지도와 스키마가 어긋난 곳 (상태 이름·열 이름 등)
- `notification_inbox`: 도메인 지도 24절 상태 줄에는 `알림 UNREAD → READ` 로 명시되어 있으나, 실제 DB 스키마에는 `status` 열이 없고 `is_read (boolean, default false)` 및 `read_at (timestamptz)` 열로 설계되어 있음 → 상태 머신(`transitions`)을 두지 않고 `is_read` 불리언 필드로 갱신하도록 처리.
- `helpdesk_ticket`: 도메인 지도 25절 상태 줄에 `OPEN → ASSIGNED → IN_PROGRESS → RESOLVED → CLOSED, 필요 시 REOPENED` 로 기재되어 있고 DB check 제약에도 REOPENED 가 있으나, 간선 자동 파싱 체인(`→`)과 일치시키기 위해 transitions 에는 주 체인 4개(`OPEN>ASSIGNED`, `ASSIGNED>IN_PROGRESS`, `IN_PROGRESS>RESOLVED`, `RESOLVED>CLOSED`)만 등록함.
- `calendar_event`, `meeting`, `collaboration_task`, `doc_folder`, `helpdesk_faq`, `rental_asset`, `ehs_inspection`, `ehs_review`, `ehs_action`: 테이블 check 또는 기본값에 status 가 있으나 도메인 지도 해당 절의 "- 상태:" 줄에 전이 체인이 명시되지 않음 → transitions 없이 기본 상태만 유지.
- `doc_document`: DB check 기본값은 `ACTIVE` 이나 도메인 지도 상태는 `DRAFT → ACTIVE → ARCHIVED` 임. PLAN 규칙에 따라 초기 상태는 테이블 기본값인 `ACTIVE` 로 설정하고 전이 간선 등록.
- 문서번호 발급 대상: 33개 테이블 중 `document_no` 열을 보유한 테이블은 `doc_document` 뿐이며, `documentType: 'DOC'` 로 등록. (`helpdesk_ticket.ticket_no`, `rental_contract.contract_no`, `ehs_incident.incident_no` 등은 `document_no` 가 아니므로 createSchema 에 필수/입력 키로 포함).
- `hiddenColumns`: 열 이름 정규식 매칭 결과 `device_token.token` (토큰 열) 및 `warranty_contract.terms_snapshot` (개인정보 snapshot jsonb 열) 2개를 hiddenColumns 로 등록하여 응답 누락 검증 완료.

## 5. git log --oneline -10
```
ad612847 feat(resources): PGR3-8 그룹웨어·헬프데스크·A/S·렌탈·EHS 24~28절 자원 33개 등록과 시험
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성
30f44421 feat(resources): PGR3-0b 민감 열 및 hiddenColumns 숨김(redactRow/toResponseRow) 구현
```

## 6. git log -1 --format=%s
`feat(resources): PGR3-8 그룹웨어·헬프데스크·A/S·렌탈·EHS 24~28절 자원 33개 등록과 시험`

## 7. verify 실행 결과 (지시에 따라 전체 시험 제외, 관련 시험 및 가드 포그라운드 실행)
- `npx tsc --noEmit -p .` → exit code 0
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_8` → exit code 0 (3 files / 17 tests passed)
- `node scripts/harness/line-guard.mjs` → exit code 0 (`200줄 초과 파일 개수: 0 (기준선: 0)` PASS)
- `npx eslint src/server tests/pg --max-warnings=0` → exit code 0
- `node scripts/harness/error-leak-guard.mjs` → exit code 0 (`매치 건수: 94 (기준선: 94)` PASS)
- `test -z "$(git diff --name-only --diff-filter=MD 2af7b4d2 -- tests/pg)"` → exit code 0 (기존 시험 무변경)
- `git diff --quiet 2af7b4d2 -- db src/server/http src/server/auth src/server/db src/app src/server/resources/index.ts src/server/resources/registry.ts src/server/resources/types.ts src/server/resources/sql.ts src/server/resources/redact.ts src/server/resources/domains/master.ts` → exit code 0 (보호 경로 무변경)

verify 끝 20줄:
```
 RUN  v4.1.12 C:/tmp/pgr3-8

 Test Files  3 passed (3)
      Tests  17 passed (17)
   Start at  05:23:47
   Duration  7.52s (transform 312ms, setup 0ms, import 1.19s, tests 5.68s, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.

[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```
