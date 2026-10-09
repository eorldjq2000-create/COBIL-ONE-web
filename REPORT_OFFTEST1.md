# REPORT: OFFTEST1

## 1. 개요 및 계획 대조
- **작업명**: OFFTEST1 — 오프라인 동기화 판정·대시보드 계산 순수화 + 테스트
- **소유권 (owns) 대조**:
  - `src/hooks/offline-sync/flushHelpers.ts` (수정, 200줄 이하: 105줄)
  - `src/hooks/offline-sync/processFlush.ts` (수정, 200줄 이하: 135줄)
  - `src/hooks/offline-sync/flushClassify.logic.ts` (신규 생성, 200줄 이하: 111줄)
  - `src/hooks/offline-sync/flushClassify.logic.test.ts` (신규 생성, 200줄 이하: 153줄)
  - `src/hooks/mydb-dashboard/useDashboardInventoryTable.ts` (수정, 200줄 이하: 155줄)
  - `src/hooks/mydb-dashboard/useDashboardInventorySignals.ts` (수정, 200줄 이하: 99줄)
  - `src/hooks/mydb-dashboard/dashboardInventory.logic.ts` (신규 생성, 200줄 이하: 80줄)
  - `src/hooks/mydb-dashboard/dashboardInventory.logic.test.ts` (신규 생성, 200줄 이하: 136줄)
  - `REPORT_OFFTEST1.md` (본 보고서)
- **owns 외 파일 변경**: 없음 (Zero-Violation)

---

## 2. 항목별 구현 내역

### 1) `flushClassify.logic.ts`
- React/Firebase import 0건의 순수 TS 모듈로 구축.
- `applySchemaMigrations`: 스키마 마이그레이션 로직 이관 (`flushHelpers.ts`에서 re-export).
- `resolveServerTs`: `updatedAt` -> `updated_at` -> `created_at` 우선순위 및 Timestamp/string 지원, 유효하지 않은 문자열 NaN 방어(0 반환).
- `isServerNewer`: 서버 시각이 `actionTs + marginMs`(기본 1000ms) 초과 시 충돌 판정 (NaN 0 정규화).
- `classifyQueuedAction`: 7일 초과(`> SEVEN_DAYS_MS`) -> `EXPIRED_REVIEW`, `requiresManualReview` -> `MANUAL_REVIEW`, 고아 -> `ORPHAN`, `_flushedAt` -> `ALREADY_FLUSHED`, 정상 -> `SEND` 순서 보장.
- `retryDecision`: 영구 오류 4종(`permission-denied`, `not-found`, `invalid-argument`, `unauthenticated`) 즉시 DLQ, 5회 도달 시 DLQ, 미만 시 재시도.
- `remapTempIds`: 큐 내 `docId` 및 얕은 `data` 필드의 임시 ID를 실제 ID로 제자리 치환 (중첩 객체 불변).
- `flushHelpers.ts`, `processFlush.ts`에서 해당 순수 함수들을 호출하도록 리팩토링 완료.

### 2) `flushClassify.logic.test.ts`
- 마이그레이션 4종 케이스 (버전 없음/현재 버전/미래 버전/입력 불변).
- 서버 시각 우선순위 3단, Timestamp 객체, 문자열 파싱, 잘못된 문자열 0 반환 검증.
- 마진 1000ms 경계값 (+1000 충돌 아님, +1001 충돌) 검증.
- 액션 분류 5종 및 7일 경계값, 순서 우선순위 검증.
- 영구 오류 4종 및 재시도 카운트 분기(3->4 RETRY, 4->5 DLQ) 검증.
- 임시 ID 제자리 치환 및 중첩 객체 불변 검증.

### 3) `dashboardInventory.logic.ts` & 훅 연동
- `sortDashboardItems`: 한국 시간 기준 `getItemDisplayStatus(it, todayKst)`를 활용한 상태 정렬 및 수량/이름/목록 정렬 순수화.
- `computeInventorySignals`: 원본 불변 객체 복제 `{ ...item, _diffDays }`로 부족·품절 및 30일 이하 임박(과거 만료 포함) 목록 계산, 잔여일 오름차순 정렬.
- `paginate` / `totalPagesOf`: 50개 단위 페이징 슬라이스 및 0건일 때 1페이지 반환.
- `useDashboardInventoryTable.ts`, `useDashboardInventorySignals.ts`가 `toKstDateString()`을 전달하여 호출하도록 변경.

### 4) `dashboardInventory.logic.test.ts`
- `todayKst = '2026-10-09'` 기준 상태 정렬 (만료됨/임박/정상), 수량/한글 이름/창고 목록 정렬 검증.
- 임박 30일 포함, 31일 제외, 과거 만료일(-8일) 최우선 배치 검증.
- 부족·품절 필터링 검증 및 원본 객체 불변성 검증.
- 0건 페이지 1, 101건 3페이지 검증.

---

## 3. 5번 항목 조사 보고

**[조사 질문]** 성공한 항목이 `_flushedAt` 을 달고 큐에 남았다가 다음 로드에서 지워질 때까지 화면의 "대기 중 n건" 숫자에 포함되는가?

**[조사 결과]** **예, 포함됩니다.**

**[근거 분석]**
1. **플러시 성공 시점 (`src/hooks/offline-sync/processFlush.ts:85, 127-128`)**:
   동기화 전송에 성공하면 `failedQueue.push({ ...action, _flushedAt: Date.now() });`로 `_flushedAt` 타임스탬프를 부여한 후, `setPendingQueue(failedQueue)` 및 `set("cobil_offline_sync_queue", failedQueue)`로 큐 배열에 그대로 보존합니다.
2. **화면 노출 카운터 (`src/hooks/useOfflineSyncQueue.ts:167`)**:
   훅에서 반환하는 `pendingQueueCount`는 `pendingQueue.length`로 단순 배열 원소 개수를 반환합니다. 헤더나 뱃지 등 UI 컴포넌트가 이 `pendingQueueCount`를 구독하여 "대기 중 n건"으로 표시하므로, `_flushedAt`이 설정된 완료 건도 배열에 포함되어 있는 한 카운트에 그대로 잡힙니다.
3. **정리 시점의 지연 (`src/hooks/useOfflineSyncQueue.ts:87-94`)**:
   `_flushedAt`이 5초 지난 항목을 걸러내는 정리는 초기 마운트 시 `loadQueue()`에서만 실행되므로, 사용자가 페이지를 새로고침하거나 창을 다시 열기 전까지는 성공한 항목이 메모리 큐에 남아있어 화면 숫자에 계속 포함되는 현상이 발생합니다.

---

## 4. Verify 실행 결과

실행 명령:
```bash
cmd /c "node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/hooks/offline-sync src/hooks/mydb-dashboard && npx vitest run src/hooks src/components/inventory src/components/dashboard src/app/api/sync && node scripts/harness/line-guard.mjs"
```

Exit code: `0`

**verify 출력 끝 10줄**:
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-offtest1


 Test Files  48 passed (48)
      Tests  260 passed (260)
   Start at  12:00:09
   Duration  2.80s (transform 5.55s, setup 0ms, import 15.80s, tests 684ms, environment 9ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
