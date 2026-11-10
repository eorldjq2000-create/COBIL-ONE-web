# REPORT PGR33-QU4 — QMS 품질 검사 대기열 및 측정치 입력·판정 화면 연결

## 1. 개요 및 의도 (Intent)
- **목적**: 품질 검사 대기열(`QmsQueueTab`)과 시료별 측정치 입력/자동 판정 모달(`QmsInspectionEntryModal`)을 v2 검사 실행 라우트로 전환하고, 옛 v1 API 의존(`apiFetch`, `/api/qms/*`)을 제거하여 v2 클라이언트(`v2List`, `v2Mutate`) 및 `x-company-id` / `Idempotency-Key` 전송 규격을 확립.
- **묶음**: W4 화면 연결 — 묶음 4: Q-U4 (QMS 품질 검사 대기열 및 측정치 입력·판정 화면 연결)

---

## 2. owns 소유권 대조 및 변경 내역

| 파일 경로 | 소유 구분 | 변경 요약 및 현황 |
|---|---|---|
| `src/components/qms/tabs/QmsQueueTab.tsx` | owns | `useAuth`로부터 `companyId`를 전달받아 `v2List('quality-inspections', { filters: { status: 'PLANNED' } }, { companyId })`로 조회하도록 보강. |
| `src/components/qms/tabs/QmsInspectionsTab.tsx` | owns | Props(`inspections`) 기반 v2 렌더링 유지. (CoA 발행은 옛 API `/api/qms/coa`이나 Q-S 서버 결손 상태로 현행 유지) |
| `src/components/qms/modals/QmsInspectionEntryModal.tsx` | owns | `v2List('quality-specs', {}, { companyId })` 연동 보강, `quality_spec_id` 기준 스펙 매핑 개선, 195줄로 200줄 래칫 가드 준수. |
| `src/components/qms/modals/QmsInspectionEntryTable.tsx` | owns | 스펙 기반 시료별 측정치 입력 및 OK/NG 선택 테이블 유지 (기능 무결성 확인). |
| `src/components/qms/modals/QmsInspectionEntryResult.tsx` | owns | 합격/불합격 판정 결과 렌더링 및 특채 승인 요청 트리거 유지. |
| `src/hooks/qms/useInspectionEntry.ts` | owns | 옛 `apiFetch('/api/qms/inspections/${inspectionId}/execute')`를 제거하고 `@/lib/v2/client`의 `v2Mutate('/api/v2/qms/inspections/${inspectionId}/execute')`로 완전 전환. `companyId` 및 `Idempotency-Key` 헤더 자동 첨부. |
| `src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx` | owns (신규) | JSDOM 환경에서 `QmsQueueTab`의 v2 대기열 로드 및 `QmsInspectionEntryModal`의 v2 스펙 조회·검사 실행(`v2Mutate`)을 엄격 검증(가짜 성공 금지 규칙 준수). |
| `tests/pg/w4_qms_inspection_entry.test.ts` | owns (신규) | PG 환경에서 대기 검사 조회 및 v2 실행 엔드포인트를 호출하는 통합 시험 (실패하는 시험 후보). |
| `REPORT_PGR33-QU4.md` | owns (신규) | 본 이행 보고서. |

---

## 3. 실패하는 시험 후보 (Failing Test Candidate)

PLAN.md 계약에 명시된 실패하는 시험 후보를 `tests/pg/w4_qms_inspection_entry.test.ts`로 작성하고 실행하여 실패를 확인하였습니다.

- **시험 이름**: `should load pending inspections and execute inspection with sample results via v2`
- **단언 항목**:
  - `expect(queueRes.status).toBe(200)` (GET `/api/v2/r/quality-inspections?status=PLANNED` -> 성공)
  - `expect(executeRes.status).toBe(200)` (POST `/api/v2/qms/inspections/${id}/execute` -> 서버 엔드포인트 미구현으로 404 수신)
  - `expect(executeRes.body.status).toMatch(/PASSED|FAILED/)`

### 실패 로그 원문

```
 RUN  v4.1.12 A:/lanes/pgr33-qu4

 ❯ tests/pg/w4_qms_inspection_entry.test.ts (1 test | 1 failed) 3300ms
     × should load pending inspections and execute inspection with sample results via v2 104ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/w4_qms_inspection_entry.test.ts > W4 QMS 품질 검사 대기열 및 측정치 실행 (Q-U4) > should load pending inspections and execute inspection with sample results via v2
AssertionError: expected 404 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 404

 ❯ tests/pg/w4_qms_inspection_entry.test.ts:94:31
     92|     }
     93|
     94|     expect(executeRes.status).toBe(200);
       |                               ^
     95|     expect(executeRes.body.status).toMatch(/PASSED|FAILED/);
     96|   });

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  12:47:15
   Duration  9.38s (transform 1.51s, setup 0ms, import 3.22s, tests 3.30s, environment 0ms)
```

---

## 4. 서버 미구현 (막힘 항목) 상세 보고

- **대기/막힘 항목**: Q-S의 `POST /api/v2/qms/inspections/[id]/execute` 서버 라우트 부재
- **위치**: `src/app/api/v2/qms/inspections/[id]/execute/route.ts` (파일 미존재)
- **사유**:
  - `quality_result` 테이블(`quality-results` 자원)이 `readOnly: true`로 보호되어 있어, 클라이언트 범용 DML로는 시료별 측정치 일괄 삽입 및 검사 상태 전이(PLANNED -> IN_PROGRESS -> PASSED/FAILED)를 원자적으로 수행할 수 없습니다.
  - 이를 위해 전용 서버 트랜잭션 라우트(`POST /api/v2/qms/inspections/[id]/execute`)가 필수적이나, 본 배치 소유권(`owns`) 범위 밖(서버 파일 미포함)이므로 임의로 생성하지 않고 PLAN.md 지침에 따라 보고 후 보류합니다.

---

## 5. UI 및 단위 검증 결과 (포그라운드 실행)

### 1) QMS 신규 UI 시험 (`vitest.ui.config.mts`)
- **명령**: `npx vitest run -c vitest.ui.config.mts src/components/qms/__tests__/qms_inspection_entry.ui.test.tsx`
- **결과**: **PASS** (2 tests passed)
```
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:51:01
   Duration  9.60s (transform 330ms, setup 0ms, import 2.12s, tests 188ms, environment 5.94s)
```

### 2) 기존 QMS 단위 시험 회귀 검증
- **명령**: `npx vitest run src/components/qms/`
- **결과**: **PASS** (3 files passed, 29 tests passed)
```
 Test Files  3 passed (3)
      Tests  29 passed (29)
   Start at  12:54:38
   Duration  358ms (transform 233ms, setup 0ms, import 372ms, tests 15ms, environment 0ms)
```

### 3) TypeScript 타입 검사
- **명령**: `npx tsc --noEmit`
- **결과**: **PASS (0 에러, exit code 0)**

### 4) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`:
  `[Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)` (exit 0)
- `node scripts/harness/view-inline-guard.mjs`:
  `PASS view-inline guard: 0 violations found` (exit 0)
- `node scripts/harness/line-guard.mjs`:
  `[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)`
  `[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.` (exit 0)

---

## 6. 결론
- `QmsQueueTab`, `useInspectionEntry`, `QmsInspectionEntryModal`의 v2 라우트 호출 및 인증/헤더 전송 규격 전환을 완료하였습니다.
- 신규 UI 테스트 2건 전원 통과 및 기존 QMS 테스트 29건 전원 통과를 확인하였습니다.
- `owns` 밖 서버 라우트(`POST /api/v2/qms/inspections/[id]/execute`) 미배포에 따른 PG 통합 시험 404 실패 원인을 정확히 기록하였습니다.
