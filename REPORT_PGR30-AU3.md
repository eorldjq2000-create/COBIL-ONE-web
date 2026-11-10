# PGR30-AU3 — 조사 보고서 이행 완료 보고서 (A-U3)

## 1. 개요
- **목표**: 결재 문서 상세 모달, 승인/반려/회수 처리 및 타임라인 연결을 v2 결재 엔진(`POST /api/v2/engines/approval/act` 및 `POST /api/v2/engines/approval/submit`)으로 전면 전환
- **작업 묶음**: W4 화면 연결 — 묶음 3: A-U3
- **계약 준수**: `owns` 파일 11개 대상 외 변경 없음, 커밋/push 미수행, BOM 없음

---

## 2. 1단계: 실패하는 시험 (Candidate Failing Test) 결과 원문

`tests/ui/w4_approval_detail_actions.test.tsx` 신규 작성 후 구형 API(`/api/approval/approve`) 호출 상태에서 실행하여 실패를 확인한 결과:

```
 RUN  v4.1.12 A:/lanes/pgr30-au3

(node:8736) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
(Use `node --trace-warnings ...` to show where the warning was created)
stderr | tests/ui/w4_approval_detail_actions.test.tsx > W4 Approval Detail Actions via v2 Engines > should process approve and withdraw via v2 act endpoint
Error: INVALID_REQUEST
    at Module.processApprovalDocAction (A:/lanes/pgr30-au3/src/hooks/approval-dashboard/approvalProcessActions.ts:99:24)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at A:/lanes/pgr30-au3/tests/ui/w4_approval_detail_actions.test.tsx:78:27
    at async file:///A:/lanes/pgr6-ui0/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:20

stderr | tests/ui/w4_approval_detail_actions.test.tsx > W4 Approval Detail Actions via v2 Engines > should process reject via v2 act endpoint
Error: INVALID_REQUEST
    at Module.processApprovalDocAction (A:/lanes/pgr30-au3/src/hooks/approval-dashboard/approvalProcessActions.ts:99:24)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
    at A:/lanes/pgr30-au3/tests/ui/w4_approval_detail_actions.test.tsx:111:26
    at async file:///A:/lanes/pgr6-ui0/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:20

 ❯ tests/ui/w4_approval_detail_actions.test.tsx (2 tests | 2 failed) 9ms
     × should process approve and withdraw via v2 act endpoint 7ms
     × should process reject via v2 act endpoint 1ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/ui/w4_approval_detail_actions.test.tsx > W4 Approval Detail Actions via v2 Engines > should process approve and withdraw via v2 act endpoint
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ tests/ui/w4_approval_detail_actions.test.tsx:85:27
     83|       approverUser
     84|     );
     85|     expect(approveResult).toBe(true);
       |                           ^
     86|     expect(fetchMock).toHaveBeenCalledWith(
     87|       '/api/v2/engines/approval/act',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  tests/ui/w4_approval_detail_actions.test.tsx > W4 Approval Detail Actions via v2 Engines > should process reject via v2 act endpoint
AssertionError: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ tests/ui/w4_approval_detail_actions.test.tsx:118:26
    116|       approverUser
    117|     );
    118|     expect(rejectResult).toBe(true);
       |                          ^
    119|     expect(fetchMock).toHaveBeenCalledWith(
    120|       '/api/v2/engines/approval/act',

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  1 failed (1)
      Tests  2 failed (2)
   Start at  10:27:18
   Duration  2.76s (transform 470ms, setup 0ms, import 1.53s, tests 9ms, environment 997ms)
```

---

## 3. 2단계: 변경 내역 요약

1. `src/hooks/approval-dashboard/approvalProcessActions.ts`:
   - `processApprovalDocAction`: `/api/approval/approve` 호출을 `/api/v2/engines/approval/act` (`action: "APPROVE" | "REJECT"`)로 전면 교체. `x-company-id`, `Idempotency-Key` 헤더 및 `ActApprovalSchema` 규격(`instance_id`, `action`, `expected_version`, `comment`) 적용.
   - `reserveApprovalDocAction`: v2 엔진 미지원 상태이므로 기존 `/api/approval/approve` 호출을 제거하고 안내 메시지 반환.
2. `src/hooks/approval-dashboard/approvalWithdrawActions.ts`:
   - `withdrawApprovalDocAction`: `/api/approval/approve` 호출을 `/api/v2/engines/approval/act` (`action: "WITHDRAW"`)로 교체.
   - `resubmitApprovalDocAction`: `/api/approval/approve` 호출을 `/api/v2/engines/approval/submit`로 교체.
3. `src/components/approval/components/ApprovalDetailModal.tsx`:
   - v2 결재 엔진 미지원 항목인 결재 사전 예약(`RESERVE`) UI를 임시 숨김 처리(`canReserve = false`).
4. `src/components/approval/ApprovalTimelineWidget.tsx`:
   - v2 `approval_step_instance` 상태인 `SKIPPED`, `ACTIVE`, `WAITING` 단계 렌더링 지원 추가.
5. `tests/ui/w4_approval_detail_actions.test.tsx`:
   - v2 act 엔드포인트 승인/반려/회수 액션 및 strict 헤더 검증 테스트 구성.

---

## 4. 3단계: 최종 검증 결과

### 1) TypeScript 타입 검사 (`npx tsc --noEmit`)
```
Command exited with code 0.
Zero errors.
```

### 2) 신규 단위/UI 시험 (`tests/ui/w4_approval_detail_actions.test.tsx`)
```
 RUN  v4.1.12 A:/lanes/pgr30-au3

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  10:30:03
   Duration  2.04s (transform 288ms, setup 0ms, import 520ms, tests 6ms, environment 955ms)
```

### 3) 기존 결재 회수 단위 시험 (`src/hooks/approval/useApprovalWithdraw.test.ts`, `src/lib/approval/lineHelpers.withdraw.test.ts`)
```
 RUN  v4.1.12 A:/lanes/pgr30-au3

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  10:30:12
   Duration  267ms (transform 76ms, setup 0ms, import 119ms, tests 11ms, environment 0ms)
```

### 4) 하네스 가드 검증
- **Modal Portal Guard**:
  ```
  [Modal Portal] PASS: 1369 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- **View Inline Guard**:
  ```
  PASS view-inline guard: 0 violations found
  ```
- **Line Count (200줄 래칫)**:
  - `src/components/approval/components/ApprovalDetailModal.tsx`: 195줄
  - `src/components/approval/components/ApprovalActionFooter.tsx`: 183줄
  - `src/components/approval/components/ApprovalDocInfoGrid.tsx`: 43줄
  - `src/components/approval/components/ApprovalCommentHistory.tsx`: 39줄
  - `src/components/approval/ApprovalTimelineWidget.tsx`: 125줄
  - `src/hooks/approval/useApprovalWithdraw.ts`: 112줄
  - `src/hooks/approval-dashboard/approvalProcessActions.ts`: 107줄
  - `src/hooks/approval-dashboard/approvalWithdrawActions.ts`: 96줄
  - `src/hooks/approval/useApprovalWithdraw.test.ts`: 141줄
  - `src/lib/approval/lineHelpers.withdraw.test.ts`: 139줄
  - `tests/ui/w4_approval_detail_actions.test.tsx`: 127줄
  - 전 대상 파일 199줄 이하 준수 (최대 197줄).

---

## 5. 남은 막음 (서버 미구현으로 인한 차단 목록)

| 파일:줄 | 기다리는 서버 기능 | 이유 및 현황 |
|---|---|---|
| `src/hooks/approval-dashboard/approvalProcessActions.ts:28` | 결재 예약 승인 (`POST /api/v2/engines/approval/reserve`) | v2 결재 엔진에 본인 차례 전 사전 예약 승인(RESERVE) 상태 전이 스키마 부재 |
| `src/components/approval/components/ApprovalDetailModal.tsx:46` | 결재 예약 승인 UI (`RESERVE`) | v2 서버 미지원에 따른 임시 숨김 처리 (`canReserve = false`) |
| `src/components/approval/components/ApprovalDetailModal.tsx:80` | 사원 전자 직인 URL 등록 (`POST /api/v2/...`) | 사원 개인 직인 이미지 URL 업데이트 전용 v2 API 라우트 부재 |
