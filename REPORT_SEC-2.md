# SEC-2 완료 보고서 — 접속기록 송신 대기함(outbox) 및 봉인 안전성 확보

## 1. 개요 및 검증 결과
- **Verify exit code**: 0 (ALL PASS)
- **명령어**: `node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/audit src/app/api/cron/minutely-dispatcher && npx vitest run src/lib/audit src/app/api/cron src/app/api/audit && node scripts/harness/line-guard.mjs`
- **Verify 출력 끝 10줄**:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-2


 Test Files  42 passed (42)
      Tests  199 passed (199)
   Start at  22:15:56
   Duration  5.42s (transform 3.34s, setup 0ms, import 52.47s, tests 1.52s, environment 8ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

---

## 2. 항목별 구현 및 결과

### (1) accessLogBucket.ts 및 accessLog.ts 분리
- `src/lib/audit/accessLogBucket.ts`: 버킷 문서 ID 계산(`bucketDocId`, `overflowDocId`), 크기 초과 에러 감지(`isSizeOverflowError`), `buildBucketWrite` 함수 추출.
- `src/lib/audit/accessLog.ts`: `writeEvent`가 `buildBucketWrite`를 사용하도록 수정하되 기존 KST 날짜/시간 버킷 ID 및 필드 구조, `throwOnError` 및 fallback 로직 등 동작을 완벽히 동일하게 유지.
- 줄 수 감축: `accessLog.ts` 182줄 → 159줄 (200줄 래칫 준수).

### (2) accessOutbox.ts 구현
- `addAccessOutboxInTx(tx, db, cc, { uid, userData, event, ua })`:
  - 업무 트랜잭션 안에서 `Companies/{cc}/AccessLogOutbox/{outboxId}`에 `{ day, event: { ...event, i: 'obx_' + outboxId }, uid, userData, ua, created_at }` 저장.
  - 업무 트랜잭션이 롤백되면 outbox도 동반 롤백되어 불일치 방지.
- `relayAccessOutboxInTx(db, cc, outboxId, now)`:
  - 단일 Firestore 트랜잭션으로 outbox 읽기 → `AccessLogSeals/{day}` 읽기 → 버킷 읽기.
  - 미봉인이면 원래 날짜 버킷, 봉인이면 오늘 버킷에 `late_of: day`, `orig_t`, `t: now`로 기록.
  - 중복 방지: 버킷에 동일 `i`가 이미 존재하면 `count` 증가 없이 안전 병합.
  - 기록 후 outbox 문서 삭제.
  - 버킷 크기 초과 시 시간 버킷(overflow) 1회 자동 재시도 (F34).
- `relayPendingOutbox(db, cc, { limit })`:
  - `created_at` 오름차순으로 대기 중인 outbox 문서를 가져와 순차 릴레이.

### (3) accessLogSeal.ts sealDay 반환 타입 및 트랜잭션 방어
- **반환 타입 변경 내용**:
  ```typescript
  export type SealDaySkipped = 'OUTBOX_PENDING' | 'CHANGED';
  export type SealDayResult = {
    day: string;
    digest?: string;
    docs?: number;
    events?: number;
    bytes?: number;
    skipped?: SealDaySkipped;
  };
  ```
- **3단계 검증 흐름**:
  1. 트랜잭션 전 `AccessLogOutbox where day == day limit 1` 확인 → 대기 문서 존재 시 WORM/봉인 생성 없이 `{ day, skipped: 'OUTBOX_PENDING' }` 반환.
  2. outbox 0건일 때만 버킷 digest 계산 후 WORM 이벤트 기록.
  3. 트랜잭션 내에서 outbox 0건 재확인 및 그 날 버킷 다시 읽어 digest 일치 여부 대조 → 일치할 때만 봉인 문서 create. digest가 변경되었으면 create 없이 `{ day, skipped: 'CHANGED' }` 반환.

### (4) minutely-dispatcher/route.ts 순서 보장
- `access-log-seal/route.ts`와 동일하게 `Companies` 컬렉션에서 `status !== 'PURGED'`인 회사 목록을 조회하여, 일일 봉인(`accessLogSeal`) 호출 바로 직전에 `relayPendingOutbox(db, cc)`를 실행하도록 3줄 배치.
- 릴레이 에러 시에도 봉인 크론이 중단되지 않도록 try/catch 분리.

### (5) 시험 결과
- `src/lib/audit/accessOutbox.test.ts` (9개 테스트 PASS):
  - 업무 트랜잭션 throw 시 outbox/업무 데이터 동반 롤백 (쓰기 0)
  - 커밋 시 outbox 문서 1건 생성 (day, i 식별자 일치)
  - relay 성공 시 버킷 이벤트 반영 및 outbox 삭제가 단일 트랜잭션으로 처리
  - 2개 동시/중복 relay 시 이벤트 1회 및 count+1 1회 보장
  - outbox 없을 시 쓰기 0
  - 동일 i 재기록 시 버킷 이벤트 수 불변
  - 이미 봉인된 날짜는 오늘 버킷에 late_of 태깅하여 기록
  - 1MB 버킷 크기 초과 시 시간 버킷으로 1회 재시도 (F34)
  - relayPendingOutbox 정상 순회
- `src/lib/audit/accessLogSeal.outbox.test.ts` (3개 테스트 PASS):
  - outbox 1건 존재 시 WORM 및 봉인 생성 차단(OUTBOX_PENDING), 0건 시 봉인 생성
  - 봉인과 relay 경쟁(두 순서 모두) 시 봉인된 날짜 버킷 변경 0 및 verifyDay OK 유지
- `src/app/api/cron/minutely-dispatcher/route.outboxOrder.test.ts` (2개 테스트 PASS):
  - 디스패처에서 relayPendingOutbox가 accessLogSeal보다 먼저 실행됨을 단언
  - relayPendingOutbox 실패 시에도 accessLogSeal 계속 실행 확인
- 기존 접속기록/봉인/크론 테스트 무수정 100% 통과 유지.

---

## 3. 수정 및 생성 파일 목록 (owns 대조)

| 파일 경로 | 작업 구분 | 줄 수 (≤200) | owns 일치 |
|---|---|---|---|
| `src/lib/audit/accessLogBucket.ts` | 신규 생성 | 56줄 | OK |
| `src/lib/audit/accessLog.ts` | 수정 | 159줄 | OK |
| `src/lib/audit/accessOutbox.ts` | 신규 생성 | 162줄 | OK |
| `src/lib/audit/accessLogSeal.ts` | 수정 | 177줄 | OK |
| `src/app/api/cron/minutely-dispatcher/route.ts` | 수정 | 152줄 | OK |
| `src/lib/audit/accessOutbox.test.ts` | 신규 생성 | 196줄 | OK |
| `src/lib/audit/accessLogSeal.outbox.test.ts` | 신규 생성 | 164줄 | OK |
| `src/app/api/cron/minutely-dispatcher/route.outboxOrder.test.ts` | 신규 생성 | 88줄 | OK |
| `REPORT_SEC-2.md` | 신규 생성 | 본 파일 | OK |

*owns 범위 외 파일은 전혀 수정되지 않았습니다.*
