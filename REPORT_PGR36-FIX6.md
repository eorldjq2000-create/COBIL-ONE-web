# REPORT PGR36-FIX6 — 합류 레인 PG 실패 2건 시험 갱신

## 1. 개요

- **Intent**: PGR36-FIX6 — 합류 레인 PG 실패 4건 중 시험이 틀린 2건을 새 동작에 맞게 고친다 (서버 코드는 일체 수정하지 않음):
  1. 채용 확정은 좌석·신원 기능 합류 전까지 서버가 의도적으로 503(`W4_RECRUITING_HIRE_SEATS_UNAVAILABLE`)으로 막는데 시험 하나가 200을 기대하던 오류 수정 및 부수 효과 0(지원서 상태/버전 보존, 직원 미생성) 단언 추가.
  2. 설비 가동률은 다른 레인이 실제로 KPI 계산을 구현했는데 시험이 옛 503(`EQUIPMENT_KPI_BASIS_NOT_INTEGRATED`)을 기대하던 오류 수정 (고정된 계산값 기대 단언 적용).
- **Risk**: medium
- **Bundle**: PG 시험 오기 2건 갱신 — 서버 변경 없이 시험 사양 일치화
- **Owns 대조**:
  - [x] `tests/pg/w4_h_recruiting.test.ts` (수정)
  - [x] `tests/pg/w4_n_shift_equipment.test.ts` (수정)
  - [x] `REPORT_PGR36-FIX6.md` (신규 작성)

---

## 2. 작업 전 실패 상태 (Baseline)

작업 착수 시점 포그라운드 실행 결과:
```
 RUN  v4.1.12 A:/lanes/pgr36-fix6

 ❯ tests/pg/w4_n_shift_equipment.test.ts (3 tests | 1 failed) 1966ms
     × records downtime, sets equipment DOWN, rejects overlap and calculates duration 88ms
 ❯ tests/pg/w4_h_recruiting.test.ts (5 tests | 1 failed) 1724ms
     × should transition candidate stage to HIRED and create education registration via v2 10ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_h_recruiting.test.ts > W4 H recruiting HTTP boundaries with real PostgreSQL > should transition candidate stage to HIRED and create education registration via v2
AssertionError: expected 503 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 503

 ❯ tests/pg/w4_h_recruiting.test.ts:185:28

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/pg/w4_n_shift_equipment.test.ts > W4 shift capacity and equipment maintenance lifecycle HTTP + PostgreSQL > records downtime, sets equipment DOWN, rejects overlap and calculates duration
AssertionError: expected 200 to be 503 // Object.is equality

- Expected
+ Received

- 503
+ 200

 ❯ tests/pg/w4_n_shift_equipment.test.ts:105:24
```

---

## 3. 수정 내역

### 1) 채용 확정 시험 (`tests/pg/w4_h_recruiting.test.ts`)
- 시험 제목 갱신: `'채용 확정은 좌석·신원 합류 전까지 막혀 있고 아무것도 바뀌지 않는다(W4_RECRUITING_HIRE_SEATS_UNAVAILABLE), 평가·교육 등록은 v2 로 동작한다'`
- 호출 전 `app.application` 행의 `status`, `row_version` 사전 조회.
- aal2 토큰 `hireApp` 호출 단언 갱신:
  - `expect(hireRes.status).toBe(503)`
  - `expect(hireJson.error?.code).toBe('W4_RECRUITING_HIRE_SEATS_UNAVAILABLE')`
- 부수 효과 0(Zero Side-Effect) 단언 추가:
  - 호출 후 `app.application`의 `status` 및 `row_version`이 호출 전과 동일함을 검증 (`expect(appAfter.status).toBe(appBefore.status)`, `expect(appAfter.row_version).toBe(appBefore.row_version)`).
  - 사번 `'EMP_HIRED_01'`의 신규 직원 행이 생성되지 않았음을 검증 (`expect(empAfter.rows.length).toBe(0)`).
- **후속 단계 의존성 검토 결과**:
  - 이후 진행되는 평가 MBO 패치(`rPatch`)와 법정의무교육 등록(`rPost`)은 `beforeAll`에서 시드된 `evaluationId` 및 `employeeId`('EMP_TEST_01')를 사용하므로 채용 확정 결과에 의존하지 않으며, 각각 200, 201로 정상 통과함을 확인 (중단 불필요).

### 2) 설비 가동률 KPI 시험 (`tests/pg/w4_n_shift_equipment.test.ts`)
- 옛 503 기대 단언을 구현된 실제 KPI 계산 응답 단언으로 교체:
  - `expect(kpi.status).toBe(200)`
  - `expect(kpiBody.equipment_id).toBe(equipId)`
  - `expect(kpiBody.events_count).toBe(1)`
  - `expect(kpiBody.availability_rate).toBe(0.9972)` (30일 = 2,592,000초 계획, 정지 7,200초 기준 고정 숫자값)
  - `expect(kpiBody.oee).toBe(0.9972)` (고정 숫자값)
  - `expect(kpiBody.basis.starts_on).toBe('2026-11-01')`
  - `expect(kpiBody.basis.ends_on).toBe('2026-11-30')`
- 시험 내부에서 동적 계산식을 중복 호출하지 않고 정확한 고정 상수 단언으로 엄격히 일치시킴.

---

## 4. 단언문(expect) 수 전후 대조

| 대상 파일 | 수정 전 expect 수 | 수정 후 expect 수 | 증감 | 비고 |
|:---|:---:|:---:|:---:|:---|
| `tests/pg/w4_h_recruiting.test.ts` | 17 | 21 | +4 | 503 상태/코드 검증 + 부수효과 0 단언 3개 추가 |
| `tests/pg/w4_n_shift_equipment.test.ts` | 21 | 26 | +5 | 503 2개 제거, 200 및 KPI 6필드 고정값 검증 7개 추가 |
| **합계** | **38** | **47** | **+9** | **단언 완화/삭제 없음, 단언 수 순증** |

---

## 5. 검증 결과 (포그라운드 실행 로그 원문)

### 1) TypeScript 컴파일 (`npx tsc --noEmit`)
```
Command exited with code 0.
0 errors.
```

### 2) Vitest PG 통합 시험 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_h_recruiting.test.ts tests/pg/w4_n_shift_equipment.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr36-fix6


 Test Files  2 passed (2)
      Tests  8 passed (8)
   Start at  20:46:10
   Duration  6.54s (transform 758ms, setup 0ms, import 1.46s, tests 4.46s, environment 0ms)

Command exited with code 0.
```

### 3) BOM 및 인코딩 검증
```
tests/pg/w4_h_recruiting.test.ts NO BOM
tests/pg/w4_n_shift_equipment.test.ts NO BOM
REPORT_PGR36-FIX6.md NO BOM
```

### 4) 작업 트리 상태 (`git status`)
```
On branch rebuild/pgr36-fix6
Changes not staged for commit:
  (use "git add <file>..." to update what will be committed)
  (use "git restore <file>..." to discard changes in working directory)
	modified:   tests/pg/w4_h_recruiting.test.ts
	modified:   tests/pg/w4_n_shift_equipment.test.ts

Untracked files:
  (use "git add <file>..." to include in what will be committed)
	.handoff-snapshot.json
	REPORT_PGR36-FIX6.md
	_prod_batches/AGY-pgr36-fix6-1/
	agy_run.log
```
*`owns`에 명시된 파일 이외의 파일은 전혀 수정되지 않았으며, 커밋/푸시는 지침에 따라 수행하지 않음.*
