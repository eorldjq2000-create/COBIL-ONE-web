# REPORT_PGR33-QU5

## 1. 개요 및 구현 요약
- **목적**: PGR33-QU5 (묶음 5: Q-U5) QMS 기준서·NCR·CAPA 및 LOT 격리보류 화면을 v2 자원 라우트로 정밀 연결하고 상태 전이 및 트랜잭션 무결성 검증.
- **수정 상세 내역**:
  1. `src/components/qms/modals/QmsConcessionModal.tsx`:
     - 특채 승인 시 `/api/v2/r/quality-inspections/${inspectionId}/transition`으로 `{ from: (inspection.status as string) || "IN_PROGRESS", to: "CONCESSION" }` 전달 (`TransitionSchema` 완전 준수).
  2. `src/components/qms/tabs/QmsCapasTab.tsx`:
     - `CapaRow` 인터페이스에 `row_version?: number` 추가.
     - 원인/대책 저장 시 PATCH `/api/v2/r/capas/${id}`에 낙관적 락을 위한 `row_version: selectedCapa.row_version ?? 1` 동봉.
     - CAPA 단계 변경 시 POST `/api/v2/r/capas/${id}/transition`으로 `{ from: selectedCapa.status, to: target_status }` 전달.
  3. `src/components/qms/tabs/QmsHoldsTab.tsx`:
     - `QmsHoldItem` 인터페이스에 `released_at?: string | null` 및 `row_version?: number` 추가.
     - `quality_hold` 테이블에 별도 status 컬럼이 없는 DB 스키마 특성을 반영하여 `const isHeld = h.status ? h.status !== "RELEASED" : !h.released_at;`로 격리/해제 상태 판정 수정. 해제된 건은 `RELEASED (해제)` 배지 노출 및 격리 해제 버튼 비활성화.
  4. `src/components/qms/tabs/QmsSpecsTab.tsx`:
     - 기준서 사용 중지 시 PATCH `/api/v2/r/quality-specs/${spec.id}`에 `valid_to: toKstDateString()`와 함께 `row_version: spec.row_version ?? 1` 전달.
  5. `src/components/qms/tabs/QmsNcrsTab.tsx`:
     - NCR의 초기 상태(`OPEN`)에서 CAPA로 승격할 경우, 서버 스키마 전이 규칙(`OPEN -> INVESTIGATING -> CAPA`)에 맞춰 2단계 상태 전이를 순차 실행하도록 보완.
  6. `src/components/qms/modals/QmsSpecEditorModal.tsx`:
     - v2 기준서 등록 인터페이스 정합 확인 (200줄 래칫 준수, 193줄).

---

## 2. 실패하는 시험 후보 및 초기 실패 확인

### 2-1. 초기 실패 원문
UI 컴포넌트 transition 페이로드 수정 전 실행 결과:
```
 RUN  v4.1.12 A:/lanes/pgr33-qu5

 ❯ src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx (4 tests | 4 failed)
     × QmsConcessionModal: sends from and to in transition body
     × QmsCapasTab: sends from and to when transitioning CAPA
     × QmsHoldsTab: displays RELEASED and disables release button when released_at exists
     × QmsSpecsTab: deactivates spec with valid_to and row_version

⎯⎯⎯⎯⎯⎯⎯ Failed Tests ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx > QmsConcessionModal: sends from and to in transition body
AssertionError: expected { target_status: 'CONCESSION' } to deeply equal { from: 'IN_PROGRESS', to: 'CONCESSION' }
- Expected
+ Received
  {
-   "from": "IN_PROGRESS",
-   "to": "CONCESSION",
+   "target_status": "CONCESSION",
  }

 FAIL  src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx > QmsCapasTab: sends from and to when transitioning CAPA
AssertionError: expected { target_status: 'IMPLEMENTED' } to deeply equal { from: 'OPEN', to: 'IMPLEMENTED' }
- Expected
+ Received
  {
-   "from": "OPEN",
-   "to": "IMPLEMENTED",
+   "target_status": "IMPLEMENTED",
  }

 FAIL  src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx > QmsHoldsTab: displays RELEASED and disables release button when released_at exists
TestingLibraryElementError: Unable to find an element with the text: RELEASED (해제).
Received: HELD (격리)
```

---

## 3. 수정 및 생성 파일 목록 (owns 엄격 준수)

| 파일 경로 | 작업 구분 | 줄 수 | 설명 |
|---|---|---|---|
| `src/components/qms/modals/QmsConcessionModal.tsx` | 수정 | 168줄 | transition 페이로드 `{ from, to: 'CONCESSION' }` 정렬 |
| `src/components/qms/tabs/QmsCapasTab.tsx` | 수정 | 166줄 | PATCH row_version 추가, transition `{ from, to }` 정렬 |
| `src/components/qms/tabs/QmsHoldsTab.tsx` | 수정 | 158줄 | `released_at` 기반 `isHeld` 판정 및 타입 보강 |
| `src/components/qms/tabs/QmsSpecsTab.tsx` | 수정 | 182줄 | PATCH valid_to 시 `row_version` 동봉 |
| `src/components/qms/tabs/QmsNcrsTab.tsx` | 수정 | 150줄 | NCR OPEN 상태 시 단계별 transition 보완 |
| `src/components/qms/modals/QmsSpecEditorModal.tsx` | 확인 | 193줄 | 기존 v2 계약 호환 확인 |
| `src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx` | 신규 | 95줄 | UI 컴포넌트 4종 v2 동작 검증 테스트 |
| `tests/pg/w4_qms_spec_ncr_capa.test.ts` | 신규 | 141줄 | PG 실DB 기반 QMS Spec/NCR/CAPA/Hold 통합 테스트 |
| `REPORT_PGR33-QU5.md` | 신규 | - | 이행 보고서 |

---

## 4. 최종 검증 결과

### 4-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```
Command exited with code 0. (0 errors)
```

### 4-2. 신규 UI 테스트 (`npx vitest run src/components/qms/__tests__/qms_spec_ncr_capa.ui.test.tsx -c vitest.ui.config.mts`)
```
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  13:02:52
   Duration  5.02s
```

### 4-3. 신규 PG 실DB 통합 테스트 (`npx vitest run tests/pg/w4_qms_spec_ncr_capa.test.ts -c vitest.pg.config.mts`)
```
 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  13:03:11
   Duration  5.04s
```

### 4-4. 기존 QMS UI 테스트 회귀 검증
```
 Test Files  2 passed (2)
      Tests  9 passed (9)
   Start at  12:59:39
   Duration  12.67s
```

### 4-5. 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  ```
  [Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- `node scripts/harness/view-inline-guard.mjs`:
  ```
  PASS view-inline guard: 0 violations found
  ```
- `node scripts/harness/line-guard.mjs`:
  ```
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```
