# REPORT_PGR8-R2: 인사 자원 보강 2차

2차 수정 5항목을 반영했다. 인사·과제 관련 최종 시험은 30개 통과했다.
계약의 확장 회귀 검증은 198개 중 4개 실패해 전체 verify 통과 상태는 아니다.
실패 파일은 owns 밖이므로 수정하지 않았다. 커밋·push·배포·전체 하네스는 실행하지 않았다.

## 1. bundle_fix 반영

1. `downloadLogsResource`를 `hr_approval_hr3.ts`의 `hrEducationExitResources`에 넣었다.
   기존 `hr_approval.ts` → `resources/index.ts` 경로로 운영 기본 등록에 포함된다.
   시험 전용 개별 등록을 제거하고 운영 등록 함수를 사용한다. 기본 API 경로의 404 재현 후 405/200을 확인했다.
   `pgr3_7_registry.test.ts`는 추가 테이블 목록과 readOnly 개수·목록 단언만 수정했다.
2. `application.stage`의 추가 DDL·생성/수정 스키마·목록·필터를 제거했다.
   옛 `src/app/[lang]/hr/recruiting/types.ts:5`는 단계 5개만 표현하며 별도 상태와 병존할 근거가 없다.
   기존 status 및 `/transition`을 사용하고 목록에 status를 노출한다.
   `0001_init.sql:2104`와 기준 커밋의 기존 status에는 OFFERED/WITHDRAWN이 이미 있다.
   공유 check·enum·기존 전이 그래프는 재정의하지 않았다. APPLIED 이후 SCREENING → INTERVIEW → OFFERED → HIRED 전이를 시험했다.
3. 계획 분은 `project_task.planned_minutes`로 이동했다. `timesheet`에는 추가하지 않는다.
   옛 과제의 `planned_hours`를 분으로 환산하는 단위 계약이며, 8시간 20분 → 500분 생성·조회·수정을 시험했다.
   기존 timesheet의 과제 연결·실적 minutes·승인 상태를 재사용하고 과제별 목록 필터를 추가했다.
4. `hr_approval_hr2.ts`의 휴가·주기·채용 스키마 서식과 삭제됐던 스냅숏 개인정보 주석을 `7b17d13c`대로 복원했다.
   평가 보강에 필요한 부분만 변경했다. 파일 제한을 지키기 위해 새 감사 자원은 owns 안의 hr3에 배치했다.
5. 기존 신규 시험의 평가·과제·채용·감사 검증을 4개 파일로 나눴다.
   계획 분 단언은 과제에, stage 단언은 기존 status 전이 및 stage 입력 거부에 맞춰 이관했다.
   기존 생성·목록·단건·타사 격리·비밀 숨김·append-only 단언을 보존하고 회귀 검증을 보강했다.

## 2. 추가 열·자원과 실제 근거

| 대상 | 추가 열 / 타입 | 옛 사용처(파일:줄) |
|---|---|---|
| evaluations | achievement_score / numeric(5,2) | `src/app/api/hr/evaluations/route.ts:79,144`의 achievementScore |
| evaluations | competency_score / numeric(5,2) | `src/app/api/hr/evaluations/route.ts:80,145`의 competencyScore |
| evaluations | evaluator_type / SELF·MANAGER·EXECUTIVE·PEER | `src/app/api/hr/evaluations/route.ts:7,81,146`, 임원 평가 `src/app/api/hr/mbo/services/mboSubmissionActions.ts:79,130`; 4개 값은 PLAN 명시 |
| evaluations | self_score / numeric(5,2) | `src/app/[lang]/hr/mbo/components/types.ts:13`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:32` |
| evaluations | manager_score / numeric(5,2) | `src/app/[lang]/hr/mbo/components/types.ts:16`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:73` |
| evaluations | executive_score / numeric(5,2) | `src/app/[lang]/hr/mbo/components/types.ts:20`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:130` |
| evaluations | weighted_total_score / numeric(5,2) | `src/app/[lang]/hr/mbo/components/types.ts:24`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:134` |
| evaluations | grade / S·A·B·C·D | `src/app/[lang]/hr/mbo/components/types.ts:25`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:135` |
| evaluations | mbo_status / SELF_PENDING·MANAGER_PENDING·EXECUTIVE_PENDING·COMPLETED | `src/app/[lang]/hr/mbo/components/types.ts:12`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts:27,35,63,74,101,136` |
| project-tasks | planned_minutes / nullable integer >= 0 | `src/validators/wbsTimesheet.schema.ts:6,12`의 과제 planned_hours, `src/app/api/hr/wbs-timesheet/route.ts:97`, `src/hooks/hr/useWbsTimesheet.ts:19` |
| download-logs | 신규 readOnly 자원 / app.download_log | `src/app/[lang]/hr/recruiting/logs/components/RecruitingLogsContent.tsx:13,15,16,30,32` |
| download_log | applicant_id / text, downloaded_by / text, downloaded_at / timestamptz | `src/app/api/hr/recruiting/download-sar/route.ts:148,150,151`의 applicantId/downloadedBy/downloadedAt |

`0001_init.sql`에는 download_log가 없어 0026에서 새 테이블·회사 RLS·append-only 트리거를 추가했다.
추가하는 check는 새 열에만 적용한다. 기존 status check·enum 및 0001~0020은 변경하지 않았다.
후보 성명은 기존 암호문 저장 및 readOnly를 유지하며, 성명 암호문·이메일 해시를 단건·목록에서 숨긴다.
평가 result_snapshot도 숨긴다. 감사 로그에는 성명·이메일·전화 원문 필드를 추가하지 않았다.

## 3. 수정 파일(모두 owns 안)

- `src/server/resources/domains/hr_approval_hr2.ts`
- `src/server/resources/domains/hr_approval_hr3.ts`
- `src/server/resources/domains/master2_project.ts`
- `db/migrations/0026_res_hr.sql`
- `tests/pg/fixtures/pgr8_r2_fixture.ts`
- `tests/pg/pgr8_r2_res_hr.test.ts`
- `tests/pg/pgr8_r2_projects.test.ts`
- `tests/pg/pgr8_r2_recruiting.test.ts`
- `tests/pg/pgr8_r2_download_logs.test.ts`
- `tests/pg/pgr3_7_registry.test.ts` (목록·개수 단언만)
- `REPORT_PGR8-R2.md`

시작 시 이미 있던 PLAN.md 변경, .handoff-snapshot.json, _prod_batches/AGY-pgr8-r2-1/, agy_run.log는 수정하지 않았다.
서버 파일·시험·SQL은 BOM 없이 저장했다. 추가·변경 파일은 200줄 이하이며 src line-guard도 통과했다.

## 4. 시험 결과(원문)

먼저 시험을 분리·보강하고 운영 등록 fixture로 바꾼 뒤 구현 전 실행:
```text
Test Files  4 failed (4)
     Tests  8 failed | 1 passed (9)
```
등록 누락, 계획 분의 잘못된 테이블, stage 중복 열, 평가 목록의 가중 점수·등급 누락이 실제 실패했다.

수정 직후 신규 시험:
```text
Test Files  4 passed (4)
     Tests  9 passed (9)
```

최종 인사·과제 관련 검증:
```text
Test Files  8 passed (8)
     Tests  30 passed (30)
  Duration  17.59s (transform 631ms, setup 0ms, import 3.09s, tests 13.09s, environment 1ms)
```
대상: pgr8_r2_ 4파일 + pgr3_7_ 3파일 + pgr3_1_registry.test.ts.
신규 시험 이름:
- 1. evaluations: 업적·역량 점수, 평가자 유형, MBO 3단계 점수·상태 생성 및 목록/단건 확인
- project-tasks: 계획 시간을 분으로 환산해 생성·단건·목록·수정, 회사 격리
- timesheets: 과제별 실적 생성·목록·회사 격리, 승인 전이와 잠금
- 계획 분은 과제 열에만 존재, 잘못된 단위·범위 입력은 400
- candidates: 읽기 전용, 단건·목록에서 성명 암호문과 이메일 해시 숨김
- applications: 별도 stage 없이 생성·수정·연속 status 전이, 금지 전이와 회사 격리
- application 테이블에 중복 상태 stage 열이 없음
- download-logs가 인사 자원 묶음과 운영 기본 레지스트리에 등록됨
- download-logs: 목록·단건 회사 격리, API 쓰기 405, DB 수정·삭제 거부

계약의 확장 회귀 검증:
```text
Test Files  3 failed | 43 passed (46)
     Tests  4 failed | 194 passed (198)
  Duration  98.74s (transform 901ms, setup 0ms, import 14.04s, tests 76.17s, environment 4ms)
```

## 5. verify 명령과 exit code

| 실행한 명령 | exit / 결과 |
|---|---|
| `npx.cmd tsc --noEmit -p .` | 0, 출력 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader=native tests/pg/pgr8_r2_ --reporter=verbose` (구현 전 / 후) | 1 (8 실패) / 0 (9 통과) |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader=native tests/pg/pgr8_r2_ tests/pg/pgr3_ --reporter=verbose` | 1, 194 통과·4 실패 |
| `node scripts/harness/line-guard.mjs` | 0, 아래 원문 |
| `npx.cmd eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 0, 출력 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader=native tests/pg/pgr8_r2_ tests/pg/pgr3_7_ tests/pg/pgr3_1_registry.test.ts --reporter=verbose` | 0, 30 통과 |
| 기존 시험 변경 금지의 PowerShell 동등 검사(아래) | 0 |

```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
PASS: no existing tests changed except permitted registry assertions
```
기존 시험 검사는 `git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg` 결과에서 정확히
`tests/pg/pgr3_7_registry.test.ts`만 제외하고 나머지 경로가 0개인지 PowerShell로 검사했다.
허용된 기존 시험 diff도 확인했으며 다른 단언 변경은 없다.

환경 우회: 원래 `npx`는 PowerShell npx.ps1 실행 정책으로 시작 전에 실패해 npx.cmd를 썼다.
Vitest 기본 config 번들러는 공유 node_modules/.vite-temp 쓰기가 EPERM으로 실패했다.
저장소 설정 변경 없이 `--configLoader=native`로 동일 config·대상 시험을 포그라운드 실행했다.
ESLint `--ext .ts`와 검사 경로·경고 임계값 0 모두 정상 통과(exit 0)했다.

## 6. 처리하지 못한 검증 / owns 밖 발견 사항

| 파일:줄 | 실제 실패와 후속 조치 |
|---|---|
| `tests/pg/pgr3_z_registry.test.ts:65` | 자원 수 232 고정 단언, 현재 233. 새 감사 자원 등록에 맞춰 기대 개수 갱신 필요 |
| `tests/pg/pgr3_z_registry.test.ts:88` | 도메인 지도 밖 자원 없음 단언에 download_log 검출. 새 감사 테이블을 명시적으로 기대하는 목록 갱신 필요 |
| `tests/pg/pgr3_4_registry.test.ts:136` | 실제 listColumns 5개, 최소 기대 6개. 생산 자원 목록과 단언 정합 검토 필요 |
| `tests/pg/pgr3_6_registry.test.ts:80` | bank_reconciliation.open_item_id가 createSchema에 없다는 단언. 0020_bankrec.sql:8 추가 열과 읽기 전용 은행 자원의 검사 정합 검토 필요 |

앞의 2개는 이번 신규 자원 등록으로 발생했다. PLAN이 수정 허용한 기존 시험은 pgr3_7_registry뿐이다.
뒤의 2개와 관련한 생산·은행 자원 파일 및 시험은 기준 커밋 7b17d13c와 내용이 동일함을 직접 비교했다.
전체 기준 커밋 시험 재실행은 하지 않았으므로 기준 커밋의 실행 결과 자체는 미확인이다.
이 4개 실패를 우회하려고 자원을 미등록 상태로 돌리거나 단언을 약화하지 않았다.
전체 verify 통과를 위해서는 위 소유 범위 밖 정합 수정이 남아 있다.
