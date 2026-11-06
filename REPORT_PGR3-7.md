# REPORT PGR3-7 — 인사(21절)·결재(23절) 자원 등록

## 1. 수정 파일 (owns 대조: 전부 owns 안)
- `src/server/resources/domains/hr_approval.ts` (취합, `hrapprovalResources`)
- `hr_approval_fields.ts`(열 타입 검증기), `hr_approval_hr1.ts`, `hr_approval_shift.ts`, `hr_approval_hr2.ts`, `hr_approval_hr3.ts`, `hr_approval_appr.ts`
- `tests/pg/pgr3_7_registry.test.ts`, `pgr3_7_hr_flow.test.ts`, `pgr3_7_approval_flow.test.ts`
- `tests/pg/fixtures/pgr3_7_seed.ts`, `pgr3_7_helper.ts`, `pgr3_7_map.ts`
- `_prod_batches/PGR3-7/COMMIT_MSG.txt`, `REPORT_PGR3-7.md`
- owns 밖 수정 없음. (`PLAN.md` 는 실행 전부터 변경 상태였고 커밋하지 않음.)

## 2. 등록 수
- 자원 25개 / 지도 21절 19개 + 23절 6개 = 테이블 25개. 빠뜨린 테이블 0 (시험의 `EXCLUDED_TABLES` = 빈 배열).
- index.ts 는 건드리지 않음(통합 계약이 `hrapprovalResources` 를 import 해야 한다).

## 3. readOnly 6개
| 테이블 | 근거 |
|---|---|
| leave_ledger | 추가 전용 원장(③) |
| approval_action | append-only(③) |
| approval_step_instance | 결재 인스턴스(APPROVED 포함)의 하위 행(②) |
| severance_pay | 사직(APPROVED 포함)의 부모 FK 행(②) + 금액은 계산 엔진 몫. resourceType = `payroll_severance_pay` |
| education_record | 수료 이력 성격(③) |
| candidate | 이름이 NOT NULL 암호문(bytea)이라 이 장치로 INSERT 불가 → 규칙에 없는 판단, 아래 §5 |

readOnly 자원의 createSchema 는 빈 `.strict()` 객체(POST 가 405 로 먼저 막힘). transitions 는 지도대로 적어 두었다(inert).

## 4. 도메인 지도와 스키마가 어긋난 곳
- resignation: 테이블 check 에 `REJECTED`·`CANCELLED` 가 더 있으나 지도 상태 줄엔 없음 → 지도대로만 전이 등록.
- 직원 상태: 지도는 `ACTIVE → LEAVE/TERMINATED` 만 있고 LEAVE 복귀 전이 없음 → 만들지 않음.
- 지도 상태 줄이 있는 테이블의 초기 상태는 모두 테이블 기본값과 같음(employee ONBOARDING, leave_request DRAFT, evaluation DRAFT, application APPLIED, education_registration APPLIED, resignation REQUESTED, severance_pay DRAFT, approval_instance DRAFT, approval_step_instance WAITING).
- job_posting 은 `document_no` 가 아니라 `posting_no`(필수 입력). 문서번호 발급 대상은 leave_request(`LR`, 기준일 starts_on)·resignation(`RS`, 기준일 requested_on) 둘뿐.
- 시험의 transitions 간선 비교는 지도 21·23절 "- 상태:" 줄 파싱과 정확히 일치(예외 목록 없음).

## 5. 계획 문구와 다르게 판단한 곳 (확인 필요)
- `time` 열(shift_pattern.start_time/end_time, NOT NULL)은 "그 밖의 타입" 이지만 빼면 생성이 불가능해 `HH:MM[:SS]` 정규식으로 받음.
- createSchema 에서 뺀 열: bytea(resident_id_ciphertext·hmac, wage_terms_ciphertext, name_ciphertext, email_hmac), 암호문 동반 열(employee.resident_id_masked·pii_key_version), 승인자 신원(education_registration.approved_by — 서버 공급 값만 신뢰).
- updateSchema 생략: attendance_event(정정행으로만 보정), approval_definition·approval_definition_step(버전 행, 변경=새 version_no). approval_instance 의 스냅숏은 DRAFT 에서만 수정(editableStatuses).
- employee 는 editableStatuses=['ONBOARDING'] (계획 규칙대로 첫 상태만).
- severance_pay 는 지도 문구상 자체 상태 머신이 있으나 ② 규칙 적용으로 readOnly. 풀려면 계산 엔진 묶음에서 결정.
- 시험 DB 이름은 `cobil_pgtest_r7_<랜덤>`(전용 fixture 사용).
- 커밋은 절마다가 아니라 1건(공용 helper·fixture 를 공유해 절 단위로 쪼개면 중간 상태가 깨짐).

## 6. 범위 밖 발견(고치지 않음)
- `src/server/db/documentNo.ts` 의 `DocumentType` 유니온이 닫혀 있어 라우트가 `as any` 로 우회 중(LR·RS 도 동일). 기능에는 문제 없음.

## 7. verify 결과 (전체 하네스·전체 시험은 지시에 따라 돌리지 않음)
- `npx tsc --noEmit -p .` exit 0
- `npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_7_*.test.ts` — 3 files / 17 tests passed
- `node scripts/harness/line-guard.mjs` exit 0 (초과 0, 기준선 0)
- `npx eslint src/server tests/pg --max-warnings=0` exit 0
- `node scripts/harness/error-leak-guard.mjs` exit 0 (94/94)
- `git diff --name-only --diff-filter=MD 2af7b4d2 -- tests/pg` 빈 출력(기존 시험 수정·삭제 없음)
- `git diff --quiet 2af7b4d2 -- db src/server/http ... master.ts` exit 0 (보호 경로 무변경)
- 미실행: 전체 `vitest run -c vitest.pg.config.mts` (클로드 통합 시 실행)

verify 끝 20줄(내 시험):
```
 Test Files  3 passed (3)
      Tests  17 passed (17)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```

## 8. git log --oneline -10 (코드 커밋 직후)
```
6ab809f8 feat(resources): PGR3-7 인사·결재 21·23절 자원 25개 등록과 시험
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
`git log -1 --format=%s` → `feat(resources): PGR3-7 인사·결재 21·23절 자원 25개 등록과 시험`
