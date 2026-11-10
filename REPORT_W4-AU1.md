# REPORT: W4-AU1 결재 대시보드 수신함 및 목록 뷰 v2 연결

## 1. 개요 및 계약 이행 요약
- **목적**: 기본 결재 대시보드 화면에서 구 v1 `/api/approval/docs` 대신 v2 `/api/v2/engines/approval/inbox` 및 `/api/v2/r/approval-instances`를 호출하여 결재 대기/처리완료 목록 및 KPI를 정상 렌더링.
- **Rule 준수**:
  - `Only owns` 파일만 수정 및 생성 (owns 외 수정 0건)
  - 커밋 및 push 수행하지 않음 (계약 준수)
  - BOM 없는 UTF-8 파일 작성
  - 민감정보 및 비밀값 출력 금지 준수
  - 가짜 fetch 배제 (경로, 메서드, `x-company-id` 헤더 일치 시에만 성공 응답 반환하는 엄격한 모의 적용)

---

## 2. 수정한 파일 목록 (`owns` 범위 대조)

| 파일 경로 | 작업 내용 | `owns` 일치 여부 |
|---|---|---|
| `src/hooks/approval-dashboard/fetchApprovalData.ts` | v2 inbox(`/api/v2/engines/approval/inbox`) 및 instances(`/api/v2/r/approval-instances`) 호출 연동, `x-company-id` 헤더 주입 및 데이터 매핑 | 일치 |
| `src/hooks/useApprovalDashboard.ts` | `fetchHybridApprovalDocs` 호출 시 현재 사용자 정보(`userUid`, `userName`) 전달하여 결재선 및 상태 보존 | 일치 |
| `tests/ui/w4_approval_dashboard.test.tsx` | v2 inbox 연동 및 렌더링 검증 UI 테스트 신규 작성 (실패 선행 확인 후 통과 검증) | 일치 |
| `src/hooks/approval-dashboard/filterUtils.search.test.ts` | 기존 승인/검색 필터 단위 테스트 정상 동작 검증 | 일치 |
| `src/app/[lang]/approval/page.tsx` | owns 검토 (기존 규격 준수 확인) | 일치 |
| `src/app/[lang]/approval/components/ApprovalClientWrapper.tsx` | owns 검토 (i18n 및 v2 훅 연동 상태 확인) | 일치 |
| `src/components/approval/ApprovalDocTable.tsx` | owns 검토 (로딩 및 행 렌더링 규격 확인) | 일치 |
| `src/components/approval/components/ApprovalLineBadges.tsx` | owns 검토 (배지 렌더링 규격 확인) | 일치 |
| `src/components/approval/components/ApprovalSearchBox.tsx` | owns 검토 (검색 박스 규격 확인) | 일치 |
| `REPORT_W4-AU1.md` | 본 보고서 | 일치 |

---

## 3. 선행 실패 테스트 결과 (원문)

신규 테스트 `tests/ui/w4_approval_dashboard.test.tsx`를 작성하고 기존 구현 상태에서 실행했을 때, 구 v1 `/api/approval/docs` 호출로 인해 v2 inbox 엔드포인트 단언이 실패함을 확인했습니다:

```
 RUN  v4.1.12 A:/lanes/pgr28-au1

stderr | tests/ui/w4_approval_dashboard.test.tsx > W4 Approval Dashboard UI (v2) > should load pending approvals from v2 inbox endpoint
Error: NOT_FOUND
    at fetchHybridApprovalDocs (A:/lanes/pgr28-au1/src/hooks/approval-dashboard/fetchApprovalData.ts:25:11)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at A:/lanes/pgr28-au1/src/hooks/useApprovalDashboard.ts:55:24

 ❯ tests/ui/w4_approval_dashboard.test.tsx (1 test | 1 failed) 1121ms
     × should load pending approvals from v2 inbox endpoint 1119ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/ui/w4_approval_dashboard.test.tsx > W4 Approval Dashboard UI (v2) > should load pending approvals from v2 inbox endpoint
AssertionError: expected "vi.fn()" to be called with arguments: [ …(2) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/engines/approval/inbox",
-   Anything,
+   "/api/approval/docs?month=2026-11",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer fake-access-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/engines/approval/inbox",
-   Anything,
+   "/api/approval/docs?month=2026-11",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer fake-access-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]

Number of calls: 2

Test Files  1 failed (1)
     Tests  1 failed (1)
```

---

## 4. 구현 및 변경 내역

1. **`fetchHybridApprovalDocs` v2 엔드포인트 연동**:
   - 구 v1 `/api/approval/docs` 호출 코드를 제거하고, v2 `/api/v2/engines/approval/inbox` 및 `/api/v2/r/approval-instances`를 호출하도록 전면 전환.
   - 요청 헤더에 `x-company-id: company_code`를 필수로 주입하여 RBAC 테넌트 격리 및 v2 API 규격 준수.
   - 응답으로 수신된 inbox rows와 instance rows를 `ApprovalDocItem` 규격으로 안전하게 변환(`mapInboxRow`, `mapInstanceRow`)하고, 중복 ID를 배제하여 통합 목록 생성.
2. **`useApprovalDashboard` 사용자 컨텍스트 전달**:
   - `fetchHybridApprovalDocs`에 `appUser.uid` 및 `appUser.user_name`을 전달하여 inbox 결재선의 단계 및 승인자 상태가 현재 사용자 권한과 일치하도록 매핑.
3. **가짜 fetch 배제 원칙 준수**:
   - 단위/UI 테스트에서 단순히 무조건 성공하는 목 대신, 엔드포인트 경로(`/api/v2/engines/approval/inbox`), HTTP 메서드(`GET`), 그리고 `x-company-id` 헤더 검증을 통과한 경우에만 유효한 응답을 반환하는 엄격한 모의 객체 구현.

---

## 5. 최종 검증 결과 (원문)

### 5-1. 신규 UI 테스트 통과 (`tests/ui/w4_approval_dashboard.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr28-au1

(node:43708) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  03:15:47
   Duration  17.84s (transform 2.03s, setup 0ms, import 6.16s, tests 352ms, environment 9.82s)
```

### 5-2. 기존 검색/필터 단위 테스트 통과 (`src/hooks/approval-dashboard/filterUtils.search.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr28-au1

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  03:16:52
   Duration  5.33s (transform 1.12s, setup 0ms, import 3.59s, tests 8ms, environment 0ms)
```

### 5-3. 전체 TypeScript 컴파일 검사 (`npx tsc --noEmit`)
- 실행 명령: `npx tsc --noEmit`
- 결과: Exit Code 0 (오류 0건)
