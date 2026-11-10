# REPORT_PGR33-QU2: 환경안전(EHS) 모달 및 입력 폼 v2 연결 보고서

## 1. 개요 (Overview)
- **Task**: PGR33-QU2 — 조사 보고서(`ag-inv-qu/REPORT_AG-INV-QU.md`)의 해당 묶음 절을 그대로 이행
- **Bundle**: 묶음 2: Q-U2 — 환경안전(EHS) 모달 및 입력 폼 연결
- **Intent**: EHS 위험성평가·안전점검·안전사고·경영검토 등록/수정 모달을 v2 자원 생성/수정 라우트로 전환
- **작업 원칙**: owns 외 파일 수정 금지, 커밋 금지, BOM 없이 저장, 비밀값 출력 금지, 포그라운드 실행 검증 완료

---

## 2. 사전 실패 시험 확인 (Failing Test Verification)

신규 작성한 `src/components/ehs/__tests__/ehs_modals.ui.test.tsx`의 "실패하는 시험 후보"를 먼저 실행하여 실패를 확인하였습니다.
목(mock)은 경로, 메서드, `x-company-id` 헤더가 맞을 때만 응답하도록 엄격하게 구성되었습니다.

### 실행 명령
```bash
npx vitest run -c vitest.ui.config.mts src/components/ehs/__tests__/ehs_modals.ui.test.tsx
```

### 실패 원문 로그
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu2

(node:58280) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
 ❯ src/components/ehs/__tests__/ehs_modals.ui.test.tsx (1 test | 1 failed) 1164ms
     × should submit risk assessment and incident reports via v2 mutation 1163ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/ehs/__tests__/ehs_modals.ui.test.tsx > EHS Modals (v2) > should submit risk assessment and incident reports via v2 mutation
AssertionError: expected "vi.fn()" to be called with arguments: [ ObjectContaining{…} ]

Received:

  1st vi.fn() call:

  [
-   ObjectContaining {
-     "risk_no": Any<String>,
+   {
+     "action_due_date": "2026-12-01",
+     "countermeasure": "",
+     "countermeasure_status": "PENDING",
+     "probability": 3,
+     "reassessment_date": "2026-12-15",
+     "risk_factor": "유기용제 증기 흡입 위험",
+     "severity": 3,
+     "workplace": "제1도장공장",
    },
  ]

Number of calls: 1
```

---

## 3. 수정 내역 (Changes Made)

모든 수정은 `owns` 목록으로 지정된 파일 범위 내에서만 이루어졌습니다.

1. `src/components/ehs/RiskModal.tsx` (129줄):
   - `v2Mutate`를 통한 `/api/v2/r/ehs-risks` POST (생성) 및 PATCH (수정) 연동
   - 신규 등록 시 `risk_no` 자동 채번 및 페이로드 포함
   - `useAuth()`를 통한 테넌트 격리 헤더(`companyId: appUser?.company_code`) 전송
   - `onSubmit` 및 `onSave` 콜백 호출 지원

2. `src/components/ehs/InspectionModal.tsx` (159줄):
   - `v2Mutate`를 통한 `/api/v2/r/ehs-inspections` POST (생성) 및 PATCH (수정) 연동
   - 신규 등록 시 `inspection_no` 자동 채번 및 페이로드 포함
   - `useAuth()`를 통한 테넌트 격리 헤더 전송
   - `onSubmit` 및 `onSave` 콜백 호출 지원

3. `src/components/ehs/IncidentModal.tsx` (124줄):
   - `v2Mutate`를 통한 `/api/v2/r/ehs-incidents` POST (생성) 및 PATCH (수정) 연동
   - 신규 등록 시 `incident_no` 자동 채번 및 일시 ISO 변환 처리
   - `useAuth()`를 통한 테넌트 격리 헤더 전송
   - `onSubmit` 및 `onSave` 콜백 호출 지원

4. `src/components/ehs/ReviewModal.tsx` (148줄):
   - `v2Mutate`를 통한 `/api/v2/r/ehs-reviews` POST (생성) 및 PATCH (수정) 연동
   - 경영책임자 확인 서명 시 `handleSign`을 통한 v2 PATCH `/api/v2/r/ehs-reviews/${id}` 상태 갱신
   - `useAuth()`를 통한 테넌트 격리 헤더 전송
   - `onSubmit`, `onSave`, `onSign` 콜백 호출 지원

5. `src/components/ehs/EhsModals.tsx` (93줄):
   - 각 하위 모달에 `onSubmit` 및 `onSave`를 유연하게 바인딩
   - `isExecutive` 및 `onSignReview` 정상 전달 유지

6. `src/components/ehs/__tests__/ehs_modals.ui.test.tsx` (173줄):
   - PLAN.md 계약의 실패하는 시험 후보 및 단언 검증 구현:
     - `expect(onSaveRisk).toHaveBeenCalledWith(expect.objectContaining({ risk_no: expect.any(String) }))`
     - `expect(saveIncidentRes.status).toBe(201)` (POST `/api/v2/r/ehs-incidents`)
     - `expect(saveInspectionRes.status).toBe(201)` (POST `/api/v2/r/ehs-inspections`)
     - 반기 점검 작성 및 경영책임자 최종 서명 플로우 검증

---

## 4. 최종 검증 (Final Verification)

### (1) Postgres 데이터베이스 포트 확인 (127.0.0.1:5432)
- **명령**: `Test-NetConnection -ComputerName 127.0.0.1 -Port 5432`
- **결과**: `TcpTestSucceeded: True`

### (2) EHS UI 테스트 스위트 검증
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/ehs/__tests__/ehs_modals.ui.test.tsx`
- **결과 원문 요약**:
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu2

(node:25528) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:32:13
   Duration  2.38s (transform 175ms, setup 0ms, import 613ms, tests 248ms, environment 1.30s)
```
- **상태**: 1개 파일 2개 테스트 전체 PASS (exit code 0)

### (3) 가드 및 래칫 검증 (Harness Guards)
- `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)
- `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations found)
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)

### (4) owns 파일 줄 수 검증 (200줄 미만 원칙 준수)
- `src/components/ehs/EhsModals.tsx`: 93줄
- `src/components/ehs/RiskModal.tsx`: 129줄
- `src/components/ehs/InspectionModal.tsx`: 159줄
- `src/components/ehs/IncidentModal.tsx`: 124줄
- `src/components/ehs/ReviewModal.tsx`: 148줄
- `src/components/ehs/__tests__/ehs_modals.ui.test.tsx`: 173줄

커밋 및 push는 수행하지 않았습니다.
