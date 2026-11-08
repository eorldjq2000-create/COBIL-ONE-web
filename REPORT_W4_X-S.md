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
