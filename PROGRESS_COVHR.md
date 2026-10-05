# PROGRESS_COVHR — 부서·인사평가 동작 테스트 완료 보고

## 1. 개요
- 작업 목적: COVHR — 코빌원 품질·운영 커버리지 보강 2차. 줄 커버리지 0%였던 조직(부서) 생성·수정·삭제·배정 및 인사평가(MBO) 제출·기간 처리 서버 로직 4개 파일에 소스 수정 없이 동작 테스트 추가.
- 소스 코드 무변경 원칙 준수 (`src/app/api/hr/departments/createUpdateDept.ts`, `deleteAssignDept.ts`, `src/app/api/hr/mbo/services/mboSubmissionActions.ts`, `mboPeriodActions.ts` 변경 없음).
- 신규 테스트 4개 파일 모두 200줄 이하 유지 (183, 175, 171, 165줄).

---

## 2. 경우별 검증 결과 표

| 검증 항목 | 대상 기능 | 검증 시나리오 및 동작 | 결과 | 비고 |
| :--- | :--- | :--- | :---: | :--- |
| **1. 권한 검증** | 부서 생성/수정/삭제/배정 | 일반 사원 또는 타 지점 지점장 요청 시 403 거부 및 DB 쓰기 0회 | PASS | 권한 격리 확인 |
| | MBO 자가/부서장/임원평가 | 타인의 자가평가(403), 비지정 부서장(403), 비인가 임원(403) 거부 및 쓰기 0회 | PASS | 다단계 권한 확인 |
| **2. 입력 검증** | 부서 생성/수정/모듈 | 필수 필드(`dept_name`, `branch`, `dept_id`) 누락 및 유효하지 않은 `allowed_modules` 키 입력 시 400 반환, 부수효과 0회 | PASS | 엄격 검증 확인 |
| | 부서 삭제/멤버배정 | `dept_id` 누락 또는 `member_uids` 비배열 시 400 반환, batch 쓰기 0회 | PASS | 부수효과 0회 |
| | MBO 제출/기간 생성 | `eval_id` 누락, 점수 누락, 음수(-1)·초과(105)·NaN 점수, 기간 필수값 누락 시 400 반환, 쓰기 0회 | PASS | 점수 0~100 유효성 확인 |
| **3. 정상 경로** | 부서 생성 | 본인 지점장/이사 권한 정상 생성, 부서장 `Users.dept_ids` 동기화 및 WORM 감사로그 기록 | PASS | 상태 및 로그 단언 |
| | 부서 수정 / 모듈 | 부서명·부서장 변경, `allowed_modules` 갱신 및 WORM 감사로그 기록 | PASS | 상태 및 로그 단언 |
| | 부서 삭제 | 소속 직원(`dept_ids` 및 legacy `dept_id`) 정리 후 부서 문서 일괄 삭제 커밋 | PASS | 일괄 정리 확인 |
| | 멤버 배정 | 추가(`addedUids`)/제외(`removedUids`) 멤버별 `Users.dept_ids` 동기화 및 부서 문서 갱신 | PASS | 배치 원자성 확인 |
| | MBO 자가/부서장/임원 | 자가(MANAGER_PENDING 전이) -> 부서장(EXECUTIVE_PENDING 전이) -> 임원(COMPLETED 전이, 가중총점·등급 S/A/B 산출) | PASS | 평가 파이프라인 검증 |
| | MBO 기간 생성/종료 | 기간 OPEN 및 부서 소속 직원별 평가 문서 일괄 생성 / 기간 CLOSED 전이 | PASS | 일괄 생성 확인 |
| **4. 중복 / 재시도** | 부서 생성 중복 | 동일 부서명으로 2회 호출 시 중복 생성됨 | PASS | `[결함 후보]` 고정 |
| | 부서 삭제 재시도 | 이미 삭제된 부서 재삭제 시도 시 404 반환 | PASS | 멱등 방어 확인 |
| | MBO 평가 재제출 | 이미 상태 전이된 평가에 대해 재제출 시 400 거부 | PASS | 상태 머신 방어 확인 |
| | MBO 기간 중복 생성 | 동일 기간명으로 2회 생성 시 중복 기간 및 평가 문서 생성됨 | PASS | `[결함 후보]` 고정 |
| **5. 부분 실패** | 부서 생성 부분실패 | 부서 set 성공 후 부서장 유저 update 실패 시 부서 문서만 남는 비원자적 결함 고정 | PASS | `[결함 후보]` 고정 |
| | MBO 기간 부분실패 | `periodRef.set()` 후 평가 문서 `batch.commit()` 실패 시 고아 기간 문서 잔존 결함 고정 | PASS | `[결함 후보]` 고정 |
| **6. 부서 삭제 분기** | 소속 직원 / 하위 부서 | 소속 직원 `dept_ids` 제거 정상 고정. 하위 부서(child depts) 처리 분기는 코드상 부재 | PASS | "하위 부서 분기 없음" |

---

## 3. [결함 후보] 목록 (파일:줄·재현 입력)

1. **`src/app/api/hr/departments/createUpdateDept.ts:43-57` (부서 생성 멱등성/중복 방지 부재)**
   - 재현 입력: `{ dept_name: '마케팅부', branch: '본사' }`를 동일 context로 2회 연속 호출
   - 현상: `deptsColRef.doc()`이 매번 새 문서 ID를 발급하여 동일한 이름의 부서가 중복 생성됨.

2. **`src/app/api/hr/departments/createUpdateDept.ts:57-68` (부서 생성과 유저 부서장 갱신의 비원자적 부분 쓰기)**
   - 재현 입력: `head_uid` 지정 후 부서 생성 요청 시, `Users.doc(head_uid).update` 실패 발생
   - 현상: `newDocRef.set()`이 트랜잭션 없이 먼저 커밋되어, 부서장은 미등록된 채 부서 문서만 생성되는 불일치 발생.

3. **`src/app/api/hr/departments/deleteAssignDept.ts:111-126` (멤버 배정 시 외래키 무결성 부재)**
   - 재현 입력: `{ dept_id: 'dept_1', member_uids: ['u_ghost_999'] }` (존재하지 않는 사용자 UID 전달)
   - 현상: `userDoc.exists` 검사로 유저 업데이트만 스킵되고, `Departments.member_uids`에는 유효하지 않은 UID가 저장됨.

4. **`src/app/api/hr/mbo/services/mboPeriodActions.ts:22, 86` (평가 기간 생성과 평가 문서 배치의 비원자적 부분 쓰기)**
   - 재현 입력: `createEvaluationPeriod` 호출 시 `batch.commit()` 에러 또는 쿼리 실패
   - 현상: `periodRef.set(periodData)`가 배치 커밋 이전에 먼저 단독 실행되어, 평가 문서는 0건인데 OPEN 상태인 고아 기간 문서가 남음.

5. **`src/app/api/hr/mbo/services/mboPeriodActions.ts:13-22` (평가 기간 중복 생성 방지 부재)**
   - 재현 입력: 동일한 `{ name: '2026 상반기', start_date, end_date }`로 2회 호출
   - 현상: 기간명 중복 검증 없이 매번 새로운 period_id와 평가 문서들이 중복 생성됨.

6. **`src/app/api/hr/mbo/services/mboPeriodActions.ts:95` (미존재 기간 종료 시 비제어 예외 발생)**
   - 재현 입력: `{ period_id: 'non_existent_id' }`로 `closeEvaluationPeriod` 호출
   - 현상: 사전 get() 확인 없이 바로 `doc(period_id).update()`를 호출하여 Firestore NOT_FOUND 예외 발생(500 에러 유발 가능).

7. **`src/app/api/hr/mbo/services/mboSubmissionActions.ts:28, 62, 119` (평가 제출 동시성 제어 부재)**
   - 재현 입력: 동일 평가 건에 대해 거의 동시에 2개 이상의 제출 요청 도착
   - 현상: 트랜잭션이나 preconditions 없이 `evalRef.update()`가 실행되어 Last-Write-Wins 덮어쓰기 위험 존재.

---

## 4. 커버리지 실측 결과 (목표: 각 60% 이상)

```text
-----------------------------------|---------|----------|---------|---------|-------------------
File                               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-----------------------------------|---------|----------|---------|---------|-------------------
src/app/api/hr/departments/        |         |          |         |         |                   
  createUpdateDept.ts              |   91.48 |    69.23 |     100 |   92.04 | 32,71,83,98,158   
  deleteAssignDept.ts              |   96.05 |    68.75 |   88.88 |   97.18 | 76,161            
src/app/api/hr/mbo/services/       |         |          |         |         |                   
  mboSubmissionActions.ts          |   89.83 |    80.88 |     100 |   89.83 | 50,55,75,79,85,90 
  mboPeriodActions.ts              |     100 |    73.33 |     100 |     100 |                   
-----------------------------------|---------|----------|---------|---------|-------------------
```
- `createUpdateDept.ts`: **92.04%** (목표 60% 달성)
- `deleteAssignDept.ts`: **97.18%** (목표 60% 달성)
- `mboSubmissionActions.ts`: **89.83%** (목표 60% 달성)
- `mboPeriodActions.ts`: **100.00%** (목표 60% 달성)

---

## 5. Verify 실제 실행 결과 (끝 10줄)

```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-el1


 Test Files  4 passed (4)
      Tests  40 passed (40)
   Start at  07:30:41
   Duration  404ms (transform 328ms, setup 0ms, import 474ms, tests 60ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- `npx tsc --noEmit -p .`: exit code 0 (타입 에러 0건)
- `npx vitest run`: exit code 0 (40/40 tests 통과)
- `node scripts/harness/line-guard.mjs`: exit code 0 (기준선 28개 초과 없음)
