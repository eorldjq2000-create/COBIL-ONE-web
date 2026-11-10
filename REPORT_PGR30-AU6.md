# REPORT_PGR30-AU6: 묶음 6 A-U6 — 엔터프라이즈 자동전결 화면 연결 보고서

## 1. 개요 및 계약 이행 요약
- **목적**: 엔터프라이즈 전결 화면(`[lang]/approval/enterprise`)에서 레거시 Firestore `Workflow_Docs` 직접 구독 및 구 API(`/api/approval/approve`) 대신 Postgres v2 리소스 `/api/v2/r/approval-instances` 및 전결 엔진 `/api/v2/engines/approval/act`로 완전히 연결함.
- **소유 파일(`owns`) 준수**: 계약에 지정된 owns 범위 내 파일만 수정 및 생성함.
  - `src/app/[lang]/approval/enterprise/page.tsx`
  - `src/app/[lang]/approval/enterprise/components/EnterpriseApprovalContent.tsx`
  - `src/components/approval/enterprise/EnterpriseHeader.tsx`
  - `src/components/approval/enterprise/EnterpriseKpiCards.tsx`
  - `src/components/approval/enterprise/EnterpriseDocCard.tsx`
  - `src/components/approval/enterprise/EnterpriseRejectModal.tsx`
  - `src/hooks/useWorkflowEngine.ts`
  - `src/server/engines/approval/approval.test.ts`
  - `tests/ui/w4_enterprise_approval.test.tsx`
  - `REPORT_PGR30-AU6.md`
- **원칙 준수**: UTF-8 BOM 없음, 하위 에이전트 미사용, git commit/push 미수행, 전 파일 200줄 이하 유지(최대 177줄), 포그라운드 동기 실행.

---

## 2. 작업 파일 목록 및 라인 가드 (200줄 제한 준수)

| 파일 경로 | 작업 내용 | 줄 수 (기준: <200) |
| :--- | :--- | :---: |
| `src/hooks/useWorkflowEngine.ts` | Firestore 제거, v2 `approval-instances` 조회 및 15초 폴링, `/api/v2/engines/approval/act` 연동 (`v2List`, `v2Mutate`, 멱등키/행버전 전송) | 177줄 |
| `src/app/[lang]/approval/enterprise/components/EnterpriseApprovalContent.tsx` | `useWorkflowEngine` 상태(`COMPLETED`, `APPROVED` 병합 처리) 및 기안 등록 후 `refresh` 연동 | 121줄 |
| `src/components/approval/enterprise/EnterpriseDocCard.tsx` | v2 `APPROVED` 및 `COMPLETED` 상태 동시 지원, `approval_line` 안전 렌더링 | 103줄 |
| `src/components/approval/enterprise/EnterpriseRejectModal.tsx` | 기안 문서 반려 모달 및 상태 전달 보존 | 72줄 |
| `src/components/approval/enterprise/EnterpriseKpiCards.tsx` | 전결 KPI 카운트 렌더링 유지 | 53줄 |
| `src/components/approval/enterprise/EnterpriseHeader.tsx` | 상단 헤더 및 기안 모달 트리거 유지 | 41줄 |
| `src/app/[lang]/approval/enterprise/page.tsx` | 모듈 가드 및 엔터프라이즈 전결 페이지 진입점 유지 | 11줄 |
| `src/server/engines/approval/approval.test.ts` | 결재 엔진 스키마 및 규칙 검증 단위 테스트 43건 통과 유지 | 128줄 |
| `tests/ui/w4_enterprise_approval.test.tsx` | 엔터프라이즈 자동전결 v2 연결 검증 테스트 (조회 1건, 결재승인 1건) | 92줄 |
| `REPORT_PGR30-AU6.md` | 본 이행 보고서 | - |

---

## 3. 데이터 출처 전환 대조표

| 화면/훅 위치 | 이전 레거시 출처 | 신규 v2 원장 출처 | 연동 및 처리 방식 |
| :--- | :--- | :--- | :--- |
| `useWorkflowEngine.ts` (문서 목록 조회) | Firestore `Companies/{company_code}/Workflow_Docs` (`onSnapshot`) | `GET /api/v2/r/approval-instances` (`src/app/api/v2/r/[resource]/route.ts`) | `v2List('approval-instances')` 호출, 헤더에 `x-company-id` 전달, 15초 인터벌 폴링으로 실시간 동기화 대체 |
| `useWorkflowEngine.ts` (전결 승인/반려 조치) | 구 API `POST /api/approval/approve` (`action: "PROCESS", collectionName: "Workflow_Docs"`) | `POST /api/v2/engines/approval/act` (`src/app/api/v2/engines/approval/act/route.ts`) | `v2Mutate` 호출, `instance_id`, `action`('APPROVE'/'REJECT'), `expected_version`(낙관적 락), `Idempotency-Key` 자동 주입 |
| `EnterpriseApprovalContent.tsx` / `EnterpriseDocCard.tsx` | Firestore 문서 상태 (`IN_PROGRESS`, `COMPLETED`, `REJECTED`) | Postgres `approval_instance` 상태 (`IN_PROGRESS`, `APPROVED`, `REJECTED`) | Postgres `APPROVED` 상태를 `COMPLETED`와 통합 처리하여 KPI 집계 및 직인 렌더링 일관성 보장 |

---

## 4. RED → GREEN 검증 기록

### 4.1 RED 검증 (수정 전 실패 확인)
- **시험명**: `tests/ui/w4_enterprise_approval.test.tsx`
- **실패 원문**:
```text
 FAIL  tests/ui/w4_enterprise_approval.test.tsx > enterprise approval v2 connection > should fetch enterprise workflow instances from v2 r/approval-instances
AssertionError: expected "vi.fn()" to be called with arguments: [ StringContaining{…}, Anything ]
Number of calls: 0

 FAIL  tests/ui/w4_enterprise_approval.test.tsx > enterprise approval v2 connection > should approve an enterprise instance through v2 with its current version
AssertionError: expected "vi.fn()" to be called with arguments: [ Array(2) ]
Received:
  1st vi.fn() call:
  [
-   "/api/v2/engines/approval/act",
-   ObjectContaining {
-     "body": StringContaining "\"action\":\"APPROVE\"",
+   "/api/approval/approve",
+   {
+     "body": "{\"action\":\"PROCESS\",\"collectionName\":\"Workflow_Docs\",\"approvalId\":\"33333333-3333-4333-8333-333333333333\",\"approvalAction\":\"APPROVED\",\"expected_step_index\":0}",
+     "headers": {
+       "Content-Type": "application/json",
+     },
      "method": "POST",
    },
  ]
```

### 4.2 GREEN 검증 (수정 후 통과 확인)
- **시험명**: `tests/ui/w4_enterprise_approval.test.tsx`
- **실행 결과**:
```text
 RUN  v4.1.12 A:/lanes/pgr30-au6

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  10:51:00
   Duration  4.67s (transform 100ms, setup 0ms, import 765ms, tests 174ms, environment 3.18s)
```

---

## 5. 최종 검증 요약

### 5.1 타입 검사 (`npx tsc --noEmit`)
- **결과**: Exit code 0 (오류 0건)

### 5.2 결재 엔진 단위 테스트 (`src/server/engines/approval/approval.test.ts`)
```text
 Test Files  1 passed (1)
      Tests  43 passed (43)
   Start at  10:50:49
   Duration  1.07s
```

### 5.3 v2 훅 단위 테스트 (`src/hooks/v2/`)
```text
 Test Files  3 passed (3)
      Tests  15 passed (15)
   Start at  10:44:48
   Duration  4.33s
```

### 5.4 UI 회귀 테스트 (`npx vitest run -c vitest.ui.config.mts`)
```text
 Test Files  90 passed (90)
      Tests  317 passed (317)
   Start at  10:44:57
   Duration  151.71s
```

### 5.5 하네스 정적 가드 검증
- **Modal Portal Guard**: `node scripts/harness/modal-portal-guard.mjs`
  - `[Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements` (Exit code 0)
- **View Inline Guard**: `node scripts/harness/view-inline-guard.mjs`
  - `PASS view-inline guard: 0 violations found` (Exit code 0)
- **Line Guard**: 전 소유 파일 200줄 미만 준수 (최대 177줄)
