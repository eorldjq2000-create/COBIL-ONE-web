---
intent: PGR8-R2 — 자원 보강(인사). 화면 연결 1차(PGR6 UI1~6)에서 화면이 쓰는 필드가 v2 범용 자원에 없거나(지어낸 필드로 메운 사고가 있었다) 자원이 readOnly·부재여서 보류된 화면을 풀기 위해, 옛 화면이 실제로 쓰는 필드를 대조해 자원·열을 보강한다.
risk: medium
owns:
  - src/server/resources/domains/hr_approval_hr1.ts
  - src/server/resources/domains/hr_approval_hr2.ts
  - src/server/resources/domains/hr_approval_hr3.ts
  - src/server/resources/domains/master2_project.ts
  - db/migrations/0026_res_hr.sql
  - tests/pg/pgr8_r2_*.test.ts
  - tests/pg/fixtures/pgr8_r2_*.ts
  - REPORT_PGR8-R2.md
  - tests/pg/pgr3_7_registry.test.ts (자원 수·목록 단언만)
owns_source: 클로드 확인(11-08 01:35, rebuild/pgr2-int 7b17d13c) — 보류 사유 분류는 서브에이전트 검수(A:/lanes/_review_ui/ 로그, 각 레인 A:/lanes/pgr6-ui1~6/REPORT_PGR6-UI*.md 의 보류 표). 자원 정의 파일은 src/server/resources/domains/ 아래 — 위 owns 파일 이름이 실제와 다르면 같은 자원이 정의된 실제 파일로 바꿔 쓰고 REPORT 에 적어라(다른 R 계약과 겹치는 파일이면 고치지 말고 REPORT 에 남긴다). 마이그레이션 번호는 0026 고정(다른 계약이 0021~0029 를 나눠 쓴다). 마지막 기존 마이그레이션은 0020.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r2_ tests/pg/pgr3_ && node scripts/harness/line-guard.mjs && npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0 && test -z "$(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg | grep -v pgr3_7_registry)"
attempt: 2
prior_failure:
  - 1차 검수 불합격: download-logs 자원을 정의만 하고 등록하지 않아 API 로 닿지 않음 / applications.stage 에 근거 없는 OFFERED·WITHDRAWN 추가, editableStatuses 가 APPLIED 뿐이라 단계 진행 후 stage 변경 불가 / timesheets.planned_minutes 근거 오인용(옛 근거는 과제 단위 planned_hours) / hr_approval_hr2.ts 전체를 불필요하게 재정렬·주석 삭제 / 시험 파일 229줄.
bundle_fix: |
  2차 할 일(이것만):
  1. downloadLogsResource 를 다른 인사 자원과 같은 방식으로 등록. pgr3_7_registry 가 자원 수·목록을 단언해 깨지면 그 단언 숫자·목록만 새 자원에 맞게 고친다(다른 단언 금지).
  2. applications.stage 값은 옛 types.ts:5 의 5개(APPLIED/SCREENING/INTERVIEW/HIRED/REJECTED)만. stage 를 status 와 따로 둘 근거가 없으면 stage 열을 없애고 기존 status 전이를 쓰게 한다 — 남기면 이유를 REPORT 에.
  3. planned_minutes 는 timesheets 가 아니라 과제(project-tasks) 쪽으로 옮긴다(옛 근거 CreateTaskSchema 의 planned_hours, 단위 분으로 환산). 이미 있으면 그걸 쓴다.
  4. hr_approval_hr2.ts 에서 이번 계약과 무관한 재정렬·주석 삭제를 7b17d13c 원문대로 되돌린다.
  5. 시험 파일 200줄 이하로 쪼갠다(단언 삭제 금지).
open:
  - none
---

포그라운드로만(시험을 백그라운드로 띄우고 기다리지 마라). 하위 에이전트 금지. 커밋·push 금지(클로드가 검수 후 커밋). BOM 없이. 한글은 편집 도구로. 파일당 200줄 이하. 기존 시험 수정 금지. 0001~0020 마이그레이션 수정 금지(새 열은 0026_res_hr.sql 에서 alter). **여러 레인이 같이 쓰는 check 제약·enum 을 다시 정의하지 마라. 화면 코드(src/app/**, src/components/**)는 고치지 마라.**

## 원칙 (클로드 확정)
- **필드를 지어내지 마라.** 추가하는 열마다 옛 화면·훅·옛 API 의 실제 사용처(파일:줄)를 REPORT 에 근거로 적는다. 근거 없는 열은 추가하지 않는다.
- 거래처명·품목명 같은 **표시용 이름은 자원에 넣지 마라** — 화면이 parties·items 목록을 따로 읽어 맞춘다.
- 금액은 bigint 원(_krw), 비율·점수는 numeric. 개인정보·비밀 값은 원문 저장 금지(해시·secret_ref).
- 새 자원은 기존 자원 정의 형식(createSchema·updateSchema·listColumns·filters·transitions·readOnly·hiddenColumns)을 그대로 따르고, pgr3_* 레지스트리 전수 시험이 계속 통과해야 한다.

## 할 일 1 (먼저): 새 열·자원마다 실패하는 시험을 먼저 쓴다(tests/pg/pgr8_r2_*.test.ts): 생성→목록 응답에 새 열이 나옴 / 다른 회사 데이터 안 보임 / 금지 전이·readOnly 위반 거부 / 비밀·개인정보 원문 미저장.

## 할 일 2
1. evaluations: 옛 hr/evaluation·hr/mbo 화면과 src/components/hr/** 가 쓰는 업적 점수(achievement_score)·역량 점수(competency_score)·평가자 유형(evaluator_type SELF/MANAGER/EXECUTIVE/PEER)과 MBO 3단계 점수·상태를 실제 열로. 점수는 numeric(5,2).
2. timesheets: WBS 과제(project_task_id)별 계획 분(planned_minutes)·실적 분·승인 상태(status DRAFT/SUBMITTED/APPROVED/REJECTED) 가 없으면 추가.
3. candidates: readOnly 이유(성명 암호화)를 유지하되, 화면이 전형 단계·상태를 바꿀 수 있게 application 쪽(applications 자원)에 stage·status 전이를 열어 준다. 성명 원문은 응답에 내보내지 않는다.
4. download-logs 자원 신설(채용 문서 내려받기 감사): 0001 에 감사 테이블이 있으면 그걸 읽기 전용 자원으로, 없으면 테이블 추가(append-only, 수정·삭제 금지 트리거).

## REPORT_PGR8-R2.md
추가한 열·자원 표(근거 파일:줄), 못 한 것과 이유, 시험 이름·통과 수(원문), verify 각 명령 exit code.
