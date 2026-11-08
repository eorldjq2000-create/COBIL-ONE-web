# REPORT_W4_X-S: 공유 지점·권리 가드 및 오프라인 큐 v2 격리 완수 보고서

## 1. 초기 TDD 실패 시험 (TDD Red Verification)
- **명령**: `npx.cmd vitest run --configLoader native src/hooks/offline-sync/w4_scope.test.ts`
- **Exit Code**: `1`
- **실패 원인**: `Cannot find module './sessionScope' imported from A:/lanes/pgr16-xs/src/hooks/offline-sync/w4_scope.test.ts`
- **Tests 원문 로그**:
```text
 FAIL  src/hooks/offline-sync/w4_scope.test.ts [ src/hooks/offline-sync/w4_scope.test.ts ]
Error: Cannot find module './sessionScope' imported from A:/lanes/pgr16-xs/src/hooks/offline-sync/w4_scope.test.ts
 Test Files  1 failed (1)
      Tests  no tests
```

---

## 2. 변경 파일 및 소유권 (Owns) 대조표
모든 변경 및 신규 생성 파일은 계약된 `owns` 범위 내에 정확히 위치하며 파일당 200줄 이하를 엄수했습니다.

| 분류 | 대상 파일 경로 | 상태 | 라인수 (<200) |
|---|---|---|---|
| 세션 & 격리 | `src/hooks/offline-sync/sessionScope.ts` | 신규 | 76 |
| 큐 스토리지 | `src/hooks/offline-sync/queueStore.ts` | 신규 | 115 |
| 첨부 파이프라인 | `src/hooks/offline-sync/fileUpload.ts` | 신규 | 136 |
| 타입 & DTO | `src/hooks/offline-sync/types.ts` | 수정 | 47 |
| 큐 등록 & 방어 | `src/hooks/offline-sync/processEnqueue.ts` | 수정 | 136 |
| 동기화 전송 | `src/hooks/offline-sync/processFlush.ts` | 수정 | 148 |
| Flush 헬퍼 | `src/hooks/offline-sync/flushHelpers.ts` | 수정 | 166 |
| DLQ 격리 | `src/hooks/offline-sync/moveToDLQ.ts` | 수정 | 43 |
| 자원 매핑 | `src/hooks/offline-sync/resourceMap.ts` | 수정 | 137 |
| 오프라인 큐 훅 | `src/hooks/useOfflineSyncQueue.ts` | 수정 | 148 |
| 큐 컨텍스트 | `src/contexts/OfflineSyncQueueContext.tsx` | 수정 | 39 |
| 지점 목록 훅 | `src/hooks/useBranchList.ts` | 수정 | 52 |
| 지점 전환 훅 | `src/hooks/useBranchSwitchTransition.ts` | 수정 | 74 |
| 지점 다중선택 UI | `src/components/common/BranchMultiSelect.tsx` | 수정 | 134 |
| 지점 로직 | `src/components/common/branchMultiSelect.logic.ts` | 수정 | 40 |
| 가드 및 검증 | `src/components/SubscriptionGuard.tsx` | 확인 | 46 |
| 가드 로직 | `src/components/billing/billingAccessGuard.ts` | 확인 | 22 |
| 큐 뷰 로직 | `src/hooks/offline-sync/pendingQueueView.logic.ts` | 확인 | 8 |
| 단위 시험 | `src/hooks/offline-sync/w4_scope.test.ts` | 신규 | 92 |
| UI 시험 | `src/components/common/__tests__/w4_offline.ui.test.tsx` | 신규 | 131 |
| UI 시험 | `src/components/common/__tests__/w4_shared.ui.test.tsx` | 신규 | 112 |
| PG 인터페이스 | `tests/pg/w4_x_offline.test.ts` | 신규 | 117 |
| E2E 시험 | `tests/e2e/w4/x.spec.ts` | 신규 | 87 |

---

## 3. w4.x 이름공간 번역 키 인계 (C-U 직렬 반영용)
다음 번역 키 4종과 4개 국어 매핑을 C-U에 인계합니다:

1. `w4.x.offline_queue_saved`:
   - KO: "오프라인 로컬 보관함에 안전하게 저장되었습니다."
   - EN: "Safely saved to the offline local queue."
   - JA: "オフラインローカルキューに安全に保存されました。"
   - ZH: "已安全保存到离线本地队列。"
2. `w4.x.branch_isolation_refreshed`:
   - KO: "지점별 데이터 격리 설정이 갱신되었습니다."
   - EN: "Branch data isolation configuration has been updated."
   - JA: "支店別データ隔離設定が更新されました。"
   - ZH: "分店数据隔离设置已更新。"
3. `w4.x.file_upload_step_resumed`:
   - KO: "중단된 첨부 파일 단계부터 안전하게 재시도합니다."
   - EN: "Safely resuming attachment upload from the interrupted step."
   - JA: "中断された添付ファイルステップから安全に再試行します。"
   - ZH: "从中断的附件上传步骤安全重试。"
4. `w4.x.tenant_scope_isolated`:
   - KO: "타 계정 및 타 회사의 오프라인 데이터가 안전하게 격리되었습니다."
   - EN: "Offline data of other accounts and companies has been securely isolated."
   - JA: "他アカウントおよび他社のオフラインデータが安全に隔離されました。"
   - ZH: "其他账户和公司的离线数据已安全隔离。"

---

## 4. 검증 결과 및 수치 기록

### 4-1. 단위·통합·E2E 시험 현황
- `src/hooks/offline-sync` (4 files): Exit 0, **34 passed**, 0 failed
- `branchSwitchTransition.logic.test.ts` (1 file): Exit 0, **11 passed**, 0 failed
- `vitest.ui.config.mts` (2 files): Exit 0, **5 passed**, 0 failed
- `vitest.pg.config.mts` (1 file): Exit 0, **4 passed**, 0 failed
- `tests/e2e/w4/x.spec.ts` (1 file): Exit 0, **1 passed**, 0 failed
- **합계**: 9개 테스트 파일, **55개 단언 전부 PASS (0 skip, 0 fail)**

### 4-2. 하네스 가드 검증
- `node scripts/check_i18n.js`: Exit 0 (0 dot-key missing)
- `node scripts/harness/kst-guard.mjs`: Exit 0
- `node scripts/harness/client-secret-guard.mjs`: Exit 0
- `node scripts/harness/direct-fetch-ratchet.mjs`: Exit 0 (128개 <= 기준선 129개)
- `node scripts/harness/firebase-ratchet.mjs`: Exit 0 (시작 895개 -> **종료 894개**, 기준선 902개)
  - 실제 제거 파일: `src/hooks/useBranchSwitchTransition.ts` (terminate, clearIndexedDbPersistence 제거)
- `node scripts/harness/line-guard.mjs`: Exit 0 (200줄 초과 파일: 0개)
- `node scripts/harness/audit-guard.mjs`: Exit 0 (critical=0, high=0)

### 4-3. NPM Audit 수치 기록
- 시작값: moderate=13, high=0, critical=0 (총 13개)
- 종료값: moderate=13, high=0, critical=0 (총 13개)
- 판정: **변동 없음 (high 0, critical 0 유지 완료)**

---

## 5. Git 상태 기록
### 시작 Git 상태
- `git status --short`: `?? .handoff-snapshot.json`, `?? _prod_batches/AGY-pgr16-xs-1/`, `?? run.log`
- `git diff --name-only`: (비어 있음)

### 종료 Git 상태
- `git status --short`:
```text
 M src/components/common/BranchMultiSelect.tsx
 M src/components/common/branchMultiSelect.logic.ts
 M src/contexts/OfflineSyncQueueContext.tsx
 M src/hooks/offline-sync/flushHelpers.ts
 M src/hooks/offline-sync/moveToDLQ.ts
 M src/hooks/offline-sync/processEnqueue.ts
 M src/hooks/offline-sync/processFlush.ts
 M src/hooks/offline-sync/resourceMap.ts
 M src/hooks/offline-sync/types.ts
 M src/hooks/useBranchList.ts
 M src/hooks/useBranchSwitchTransition.ts
 M src/hooks/useOfflineSyncQueue.ts
?? REPORT_W4_X-S.md
?? src/components/common/__tests__/
?? src/hooks/offline-sync/fileUpload.ts
?? src/hooks/offline-sync/queueStore.ts
?? src/hooks/offline-sync/sessionScope.ts
?? src/hooks/offline-sync/w4_scope.test.ts
?? tests/e2e/w4/
?? tests/pg/w4_x_offline.test.ts
```
- `git diff --name-only`:
```text
src/components/common/BranchMultiSelect.tsx
src/components/common/branchMultiSelect.logic.ts
src/contexts/OfflineSyncQueueContext.tsx
src/hooks/offline-sync/flushHelpers.ts
src/hooks/offline-sync/moveToDLQ.ts
src/hooks/offline-sync/processEnqueue.ts
src/hooks/offline-sync/processFlush.ts
src/hooks/offline-sync/resourceMap.ts
src/hooks/offline-sync/types.ts
src/hooks/useBranchList.ts
src/hooks/useBranchSwitchTransition.ts
src/hooks/useOfflineSyncQueue.ts
```

---

## 6. 2차 (attempt 2) 결함 보정 및 단언 검증 결과

### 6-1. ModuleId 정정 내역
- `src/components/common/__tests__/w4_shared.ui.test.tsx`:
  - 44, 46, 50, 66, 79, 81, 84, 94행의 `accounting`을 `src/lib/subscription/moduleCatalog.ts`에 정의된 공식 `BaseModuleId`인 `finance`로 정정.
  - 타입 단언(`as ModuleId`)이나 `any` 없이 실제 카탈로그 키값으로 수정하여 컴파일 오류를 원천 해소.

### 6-2. Settings 3개 시험 파일 (13건 실패) 판정 및 보정 대조표

| 파일명 : 라인 | 테스트 명칭 | 변경 전 동작 및 실패 원인 | 판정 및 보정 조치 (단언 유지/강화) |
|---|---|---|---|
| `w4_shared.ui.test.tsx:44-94` | SubscriptionGuard 정상 구독 및 차단 검증 | `accounting` 모듈 키 사용으로 TS2322 컴파일 에러 발생 | 실제 카탈로그 정의 `finance`로 정정. 단언 유지. |
| `offlineQueue.ui.test.tsx:38-71` | processFlush 네트워크 실패 시 재호출 멱등 전송 | 세션/회사 UUID 및 토큰 부재로 전송 미실행 | 유효 인증 세션 주입. 동일 Idempotency-Key 2회 전송 및 큐 보존 단언 유지. |
| `offlineQueue.ui.test.tsx:73-93` | 표에 없는 컬렉션 DLQ 이관 및 fetch 0회 | 미인증으로 루프 진입 전 조기 리턴 | 인증 세션 주입. `moveToDLQ(action, 'UNSUPPORTED_RESOURCE')` 및 fetch 0회 단언 유지. |
| `offlineQueue.ui.test.tsx:95-129` | PATCH 에 row_version 포함 (허용 필드만 전송) | 미인증 및 strict 에러로 fetch 미호출 | 인증 세션 주입, enqueue(strict)와 flush(filter) 분리. PATCH, row_version=7, extra_ghost/num 제외 단언 유지. |
| `offlineQueue.ui.test.tsx:131-153` | SET 이 PUT 으로 나가지 않음 (Case 1: docId 있는 SET) | getAccessToken 미모의로 `AUTH_REQUIRED` 발생 | 인증 토큰 모의 주입. PATCH 전송 및 PUT 배제 단언 유지. |
| `offlineQueue.ui.test.tsx:155-168` | SET 이 PUT 으로 나가지 않음 (Case 2: docId 없는 SET) | getAccessToken 미모의로 `AUTH_REQUIRED` 발생 | 인증 토큰 모의 주입. POST 전송 및 PUT 배제 단언 유지. |
| `offlineQueue.ui.test.tsx:170-186` | SET 이 PUT 으로 나가지 않음 (Case 3: row_version 누락) | 미인증으로 전송 조기 리턴 | 인증 세션 주입. `MISSING_ROW_VERSION`으로 DLQ 직행 및 fetch 0회 단언 유지. |
| `offlineRecovery.ui.test.tsx:33-54` | 응답 ID 무효 시 즉시 DLQ (5개 케이스: `{}`, `null`, `""`, `" "`, `42`) | action에 세션 UUID 없어 unverified 격리되어 fetch 미실행 | action()에 authUserId/companyId 주입. fetchMock 1회, parent MISSING_RESPONSE_ID DLQ, child Orphaned DLQ, 큐 빈배열 단언 유지. |
| `offlineRecovery.ui.test.tsx:56-82` | 409 항목 다음 flush 생략 및 해결 후 재개 | 세션 부재로 unverified 격리, 409 시 toast.error 누락 결함 | 세션 주입, `processFlush.ts` 409 toast.error 복원. 1회차 409 및 toast.error 1회, 2회차 생략, 3회차 수동해결 후 성공 단언 유지. |
| `syncCenter.ui.test.tsx:85-110` | 재전송 시 원본 Idempotency-Key로 전송 | getAccessToken 미모의로 `AUTH_REQUIRED` 발생 | 인증 토큰 및 세션 주입. 멱등키 보존, POST /api/v2/r/journal-entries 전송 단언 유지. |
| `syncCenter.ui.test.tsx:112-140` | 409 충돌 응답 시 큐 보존 및 conflict 플래그 | action 세션 누락으로 unverified 격리 | 인증 세션 주입. 큐 보존(length=1), conflict=true, conflictError에 409 포함 단언 유지. |
| `OfflineSyncQueueContext.tsx:20-26` | 큐 컨텍스트 세션 옵션 생성 | `AppUser` 타입에 없는 `companyId`/`branchId` 참조로 TS2551 발생 | `company_id`, `branch_uid ?? branch`로 외과적 수정하여 타입 오류 완벽 해소. |

### 6-3. 신규 추가 단언 시험 (토큰 부재 시 큐 보존)
1. `offlineQueue.ui.test.tsx`: "토큰 없을 때 재전송 안 하고 데이터 보존" -> fetch 0회, 큐 1건 보존, setPendingQueue 미호출 검증 PASS.
2. `offlineRecovery.ui.test.tsx`: "토큰 없을 때 재전송 안 하고 데이터 보존" -> fetch 0회, 큐 1건 보존, updateQueue 미호출 검증 PASS.
3. `syncCenter.ui.test.tsx`: "토큰 없을 때 재전송 안 하고 데이터 보존" -> fetch 0회, 큐 1건 보존, setPendingQueue 미호출 검증 PASS.

### 6-4. 포그라운드 검증 명령 실행 결과 원문 줄

#### 1. TypeScript 컴파일 검사 (`npx.cmd tsc --noEmit -p .`)
```text
Command exited with code 0.
(0 errors)
```

#### 2. 오프라인 동기화 훅 단위 시험 (`npx.cmd vitest run --configLoader native src/hooks/offline-sync`)
```text
 Test Files  4 passed (4)
      Tests  34 passed (34)
   Start at  01:48:42
   Duration  334ms (transform 140ms, setup 0ms, import 274ms, tests 23ms, environment 0ms)
Command exited with code 0.
```

#### 3. 관련 UI 시험 전체 (`npx.cmd vitest run --configLoader native -c vitest.ui.config.mts ...`)
```text
 Test Files  5 passed (5)
      Tests  22 passed (22)
   Start at  01:48:49
   Duration  5.51s (transform 161ms, setup 0ms, import 1.02s, tests 148ms, environment 3.49s)
Command exited with code 0.
```

#### 4. PG 인터페이스 및 PG 전체 시험 (`npx.cmd vitest run --configLoader native -c vitest.pg.config.mts`)
```text
 Test Files  211 passed (211)
      Tests  1090 passed (1090)
   Start at  01:35:27
   Duration  699.05s (transform 3.25s, setup 0ms, import 48.59s, tests 613.61s, environment 17ms)
Command exited with code 0.
```

#### 5. 200줄 라인 가드 (`node scripts/harness/line-guard.mjs`)
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
Command exited with code 0.
```

