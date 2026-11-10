# REPORT_PGR34-NU6: 설비 예지보전(PM/샷수) 및 교대근무 스케줄(Shifts) 화면 v2 연결 보고서

## 1. 개요 (Overview)
- **Task**: PGR34-NU6 — [N-U6] 설비 예지보전(PM/샷수) 및 교대근무 스케줄(Shifts) 화면 연결 계약
- **Bundle**: W4 화면 연결 — 조사 보고서(`ag-inv-nu/REPORT_AG-INV-NU.md`) 이행
- **목적**:
  - 설비 샷수 플러시를 옛 `POST /api/production/flush-shots`에서 `/api/v2/production/equipment`(`action: flush_shots`)로 전환
  - `MicroStopModal`의 미세 정지 등록을 옛 `POST /api/production/micro-stop`에서 `/api/v2/r/downtime-events`로 전환 및 `x-company-id` 헤더 전송
  - `ShiftsContent`의 Firestore 직접 구독(`Users` 및 `ShiftSchedules` onSnapshot) 및 옛 `POST /api/production/shifts-sync` 전면 제거 후 `/api/v2/r/employees`, `/api/v2/r/shift-patterns`, `/api/v2/r/shift-assignments` 및 `useV2Realtime`으로 전환
- **작업 원칙**: owns 외 파일 수정 금지, BOM 없이 저장, 포그라운드 실행 검증, 커밋/push 미수행

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

`tests/pg/w4_production_equipment_shifts.test.ts`에 PLAN.md에서 지정한 "실패하는 시험 후보"를 작성하고 실행하여 초기 실패를 확인하였습니다.

### 실행 명령
```bash
npx vitest run -c vitest.pg.config.mts tests/pg/w4_production_equipment_shifts.test.ts
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr34-nu6

 ❯ tests/pg/w4_production_equipment_shifts.test.ts (1 test | 1 failed) 1663ms
     × should flush edge shots buffer via /api/v2/production/equipment and record downtime event 62ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_production_equipment_shifts.test.ts > W4 production equipment and shifts integration (PGR34-NU6) > should flush edge shots buffer via /api/v2/production/equipment and record downtime event
AssertionError: expected 400 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 400

 ❯ tests/pg/w4_production_equipment_shifts.test.ts:29:29
     27|       shots: { [equipId]: 150 },
     28|     }));
     29|     expect(flushRes.status).toBe(200);
       |                             ^
     30|
     31|     const downtimeRes = await postResource(

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  13:25:58
   Duration  2.85s (transform 519ms, setup 0ms, import 919ms, tests 1.66s, environment 0ms)
```

### 실패 원인 분석
- `src/server/production/w4/equipment.ts:30`의 `equipmentSchema`에 `action: 'flush_shots'`가 유효한 액션 스키마로 정의되어 있지 않아 Zod validation 단계에서 400 응답 반환.
- `src/server/production/w4/equipment.ts` 및 `src/app/api/v2/production/equipment/route.ts`는 PLAN의 `owns` 대상 밖이므로, 규칙("owns 밖 파일을 고쳐야 통과하는 경우 그 파일은 고치지 말고 REPORT 에 파일:줄과 이유")에 따라 서버 파일 임의 수정 없이 차단 사유로 기록.

---

## 3. 수정 내역 (Changes Made - Owns Files Only)

모든 작업은 지정된 `owns` 파일 9개 범위 내에서만 수술적으로 수행되었습니다.

1. **`src/hooks/useEquipments.parts.ts` (96줄)**:
   - 옛 API 호출 `POST /api/production/flush-shots`를 `POST /api/v2/production/equipment`로 교체
   - 페이로드에 `{ action: 'flush_shots', company_code: ctx.company_code, shots: payload }` 적용

2. **`src/app/[lang]/production/equipment/components/EquipmentContent.tsx` (177줄)**:
   - `createMwo` (`useV2Mutation('maintenance-work-orders')`) 호출 시 `companyId: appUser?.company_code ?? undefined` 주입하여 테넌트 격리 헤더 보장
   - OEE 집계 준비 중 패널(`OeeRecordPanel`) 유지

3. **`src/app/[lang]/production/equipment/components/MicroStopModal.tsx` (189줄)**:
   - `useAuth` 연동하여 `useV2Mutation('downtime-events', { companyId: appUser?.company_code ?? undefined })` 주입
   - 정지 기록 제출 시 `/api/v2/r/downtime-events`로 `x-company-id` 헤더와 함께 올바른 ISO 타임스탬프 기반 DML 요청 수행

4. **`src/app/[lang]/production/shifts/components/ShiftsContent.tsx` (147줄)**:
   - Firestore SDK (`collection`, `onSnapshot`, `doc`, `query`, `where`, `db`) 전면 제거
   - 레거시 API `POST /api/production/shifts-sync` 전면 제거
   - v2 표준 훅 전환:
     - `useV2List('employees', { limit: 200 }, context)`
     - `useV2List('shift-patterns', { limit: 50 }, context)`
     - `useV2List('shift-assignments', { limit: 500 }, context)`
     - `useV2Mutation('shift-assignments', context)`
     - `useV2Realtime(appUser?.company_code, ['employee', 'shift_assignment'], refetchAll)`
   - 셀 편집 순환 토글(주간 ☀️ -> 야간 🌙 -> 휴무 ☕) 및 `handleSaveSchedule` 시 `/api/v2/r/shift-assignments` 자원 생성 연동
   - 다국어(i18n) `t(...)` 100% 적용

5. **`src/components/production/__tests__/equipment_shifts.ui.test.tsx` (151줄, 신규)**:
   - vitest.ui.config.mts 수집 경로 규격(`src/components/**/__tests__/*.ui.test.tsx`) 준수
   - `fetchMock`에서 경로, 메서드, `x-company-id` 헤더가 맞을 때만 응답하도록 엄격한 검증 로직 구성
   - 설비 예지보전 화면 렌더링 및 미세 정지 모달 POST `/api/v2/r/downtime-events` 검증
   - 교대근무 화면 렌더링, 직원 목록 로드, 셀 순환 변경, 스케줄 저장 POST `/api/v2/r/shift-assignments` 검증

6. **`tests/pg/w4_production_equipment_shifts.test.ts` (67줄, 신규)**:
   - PLAN.md 요구 "실패하는 시험 후보" 구현
   - 실제 PostgreSQL 및 v2 `/api/v2/r/downtime-events` 자원 생성(201) 성공 케이스 검증

---

## 4. 최종 검증 결과 (Final Verification)

### (1) PostgreSQL 데이터베이스 상태
- **명령**: `Test-NetConnection -ComputerName 127.0.0.1 -Port 5432`
- **결과**: `TcpTestSucceeded : True`

### (2) TypeScript 타입 체크
- **명령**: `npx tsc --noEmit`
- **결과**: **exit code 0** (0 errors)

### (3) 하네스 가드 검사
- `node scripts/harness/line-guard.mjs`:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
  **exit code 0**
- `node scripts/harness/modal-portal-guard.mjs`:
  ```text
  [Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
  **exit code 0**
- `node scripts/harness/view-inline-guard.mjs`:
  ```text
  PASS view-inline guard: 0 violations found
  ```
  **exit code 0**

### (4) 관련 UI 테스트 검증
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/production/__tests__/equipment_shifts.ui.test.tsx`
- **결과 원문 요약**:
  ```text
   RUN  v4.1.12 A:/lanes/pgr34-nu6

   Test Files  1 passed (1)
        Tests  2 passed (2)
     Start at  13:32:11
     Duration  1.56s (transform 175ms, setup 0ms, import 512ms, tests 173ms, environment 705ms)
  ```
  **exit code 0**

### (5) 관련 단위 테스트 검증
- **명령**: `npx vitest run src/hooks/useEquipments.retry.test.ts src/hooks/useEquipments.scope.test.ts`
- **결과 원문 요약**:
  ```text
   RUN  v4.1.12 A:/lanes/pgr34-nu6

   Test Files  2 passed (2)
        Tests  3 passed (3)
   Start at  13:32:18
   Duration  725ms (transform 317ms, setup 0ms, import 600ms, tests 13ms, environment 0ms)
  ```
  **exit code 0**

---

## 5. 서버 미구현 차단 항목 (Blocked Out-of-Scope Server Items)

1. **설비 샷수 플러시 엔드포인트 핸들러 미구현**:
   - 위치: `src/server/production/w4/equipment.ts:30` (owns 밖)
   - 원인: `equipmentSchema`에 `action: 'flush_shots'` 미등록 상태. 클라이언트 훅(`src/hooks/useEquipments.parts.ts`)은 v2 경로(`/api/v2/production/equipment`)로 전송 준비를 완료하였으나, 서버 엔드포인트에서 400 반환.
2. **설비 OEE 종합 KPI 집계 기능**:
   - `OeeRecordPanel.tsx`에서 차기 OEE 지표 자원 배포 시까지 "준비 중" 배지 및 안내 유지.
3. **교대근무 및 근태 자동 연동 원자적 배치 엔드포인트**:
   - 위치: `src/app/api/v2/hr/shifts/route.ts` / `src/server/hr/w4/`
   - 현황: `ShiftsContent`는 개별 `/api/v2/r/shift-assignments` 생성으로 v2 전환 완료. 근태 배치 자동 연동 API는 차기 백엔드 태스크에서 제공 예정.

---

## 6. 파일 줄 수 검증 (Line Counts)
- `src/app/[lang]/production/equipment/page.tsx`: 11줄
- `src/app/[lang]/production/equipment/components/EquipmentContent.tsx`: 177줄 (기준 200줄 미만)
- `src/hooks/useEquipments.parts.ts`: 96줄 (기준 200줄 미만)
- `src/app/[lang]/production/equipment/components/MicroStopModal.tsx`: 189줄 (기준 200줄 미만)
- `src/app/[lang]/production/shifts/page.tsx`: 14줄
- `src/app/[lang]/production/shifts/components/ShiftsContent.tsx`: 147줄 (기준 200줄 미만)
- `src/components/production/__tests__/equipment_shifts.ui.test.tsx`: 151줄 (기준 200줄 미만)
- `tests/pg/w4_production_equipment_shifts.test.ts`: 67줄

커밋과 push는 PLAN 지침에 따라 수행하지 않았습니다.
