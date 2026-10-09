# REPORT_QFIX1

## 1. 수정 파일 목록 (owns 대조)
- `src/hooks/offline-sync/pendingQueueView.logic.ts`: 생성 (화면용 미전송 큐 필터 함수 `visiblePendingQueue`)
- `src/hooks/offline-sync/pendingQueueView.logic.test.ts`: 생성 (단위 테스트 6개 케이스 전체 통과)
- `src/hooks/useOfflineSyncQueue.ts`: 수정 (useMemo를 통해 visiblePendingQueue를 거친 대기열 및 건수 반환)
- `REPORT_QFIX1.md`: 생성 (보고서)

owns 외 수정 파일: 없음

## 2. 항목별 구현 결과
1. `pendingQueueView.logic.ts`: `visiblePendingQueue<T extends { _flushedAt?: number }>(queue: T[]): T[]` 구현. `_flushedAt`이 없는(미전송) 항목만 필터링하여 순서 유지 및 원본 배열 불변성 보장.
2. `pendingQueueView.logic.test.ts`: 6가지 핵심 시나리오(빈 배열, 전부 미전송, 섞임(보낸 것 제외 및 순서 유지), 전부 보냄 → 0, 원본 배열 불변성, `_flushedAt: 0`은 falsy이므로 보낸 것으로 보지 않음) 단위 테스트 작성 및 통과.
3. `useOfflineSyncQueue.ts`: `const visibleQueue = useMemo(() => visiblePendingQueue(pendingQueue), [pendingQueue])` 추가 및 반환 객체에서 `pendingQueue: visibleQueue`, `pendingQueueCount: visibleQueue.length` 노출. 내부 동기화/전송/적재 로직은 변경 없이 원본 `pendingQueue` 유지.
4. 소비처(SyncCenterBanner, InboundInspectContent, SyncCenterContent)는 훅의 반환값(`pendingQueue`, `pendingQueueCount`)을 그대로 소비하므로 별도 수정 없이 자동 반영됨.

## 3. verify 실제 출력 및 exit code
- 실행 명령:
```bash
npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/hooks/useOfflineSyncQueue.ts src/hooks/offline-sync/pendingQueueView.logic.ts src/hooks/offline-sync/pendingQueueView.logic.test.ts && npx vitest run src/hooks && node scripts/harness/line-guard.mjs
```
- exit code: `0`
- verify 끝 10줄:
```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-qfix1


 Test Files  38 passed (38)
      Tests  185 passed (185)
   Start at  12:07:17
   Duration  2.31s (transform 5.93s, setup 0ms, import 12.91s, tests 507ms, environment 6ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 처리하지 못한 항목
- 없음 (전체 완료)

## 5. 범위 밖이라 안 고친 발견 사항
- 없음
