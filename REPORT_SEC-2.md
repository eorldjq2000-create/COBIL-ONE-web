# SEC-2 완료 보고서 — 접속기록 송신 대기함(outbox) 및 봉인 안전성 확보 (attempt 3)

## 1. 개요 및 검증 결과
- **Verify exit code**: 0 (ALL PASS)
- **명령어**:
  ```bash
  node -e "const n=(require('fs').readFileSync('src/lib/audit/accessLogSeal.test.ts','utf8').match(/expect\(/g)||[]).length;if(n!==30){console.error('기존 단언 수 변경',n);process.exit(1)}const s=require('fs').readFileSync('src/lib/audit/accessLogSeal.ts','utf8');if(/sRef\.create\(/.test(s)){console.error('트랜잭션 밖 create 남음');process.exit(1)}console.log('OK')" && node scripts/harness/kst-guard.mjs && node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/audit src/app/api/cron/minutely-dispatcher && npx vitest run src/lib/audit src/app/api/cron src/app/api/audit && node scripts/harness/line-guard.mjs
  ```
- **Verify 출력 끝 10줄**:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-2


 Test Files  42 passed (42)
      Tests  200 passed (200)
   Start at  00:25:41
   Duration  5.54s (transform 3.36s, setup 0ms, import 50.16s, tests 1.51s, environment 7ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
- **단언 수 및 트랜잭션 밖 create 검사**:
  - `accessLogSeal.test.ts` expect( 수: 30개 (변경 없음, PASS)
  - `accessLogSeal.ts` 트랜잭션 밖 `sRef.create(`: 0건 (제거 완료, PASS)
- **존재 확인 분기 검사**: PASS (exit code 0)
  `node -e "const s=require('fs').readFileSync('src/lib/audit/accessLogSeal.ts','utf8')+require('fs').readFileSync('src/lib/audit/accessOutbox.ts','utf8');if(/\.(runTransaction|create|set|get|getAll)\s*\?/.test(s)){console.error('존재 확인 분기 남음');process.exit(1)}"`

---

## 2. 항목별 구현 및 결과

### (1) accessLogBucket.ts 및 accessLog.ts 분리
- `src/lib/audit/accessLogBucket.ts`: 버킷 문서 ID 계산(`bucketDocId`, `overflowDocId`), 크기 초과 에러 판정(`isSizeOverflowError`), `buildBucketWrite` 함수 추출.
- `src/lib/audit/accessLog.ts`: `writeEvent`가 `buildBucketWrite`를 사용하도록 수정하되 기존 KST 날짜/시간 버킷 ID 및 필드 구조, `throwOnError` 및 fallback 로직 등 동작을 완벽히 동일하게 유지.
- 줄 수 감축: `accessLog.ts` 162줄 (200줄 이하 원칙 준수).

### (2) accessOutbox.ts 구현
- `addAccessOutboxInTx(tx, db, cc, { uid, userData, event, ua })`:
  - 업무 트랜잭션 안에서 `Companies/{cc}/AccessLogOutbox/{outboxId}`에 `{ day, event: { ...event, i: 'obx_' + outboxId }, uid, userData, ua, created_at }` 저장.
  - 업무 트랜잭션이 롤백되면 outbox도 동반 롤백되어 불일치 방지.
- `relayAccessOutboxInTx(db, cc, outboxId, now)`:
  - 단일 Firestore 트랜잭션(`db.runTransaction`)으로 outbox 읽기 → `AccessLogSeals/{day}` 읽기 → 버킷 읽기.
  - 미봉인이면 원래 날짜 버킷, 봉인이면 오늘 버킷에 `late_of: day`, `orig_t`, `t: now`로 기록.
  - 중복 방지: 버킷에 동일 `i`가 이미 존재하면 `count` 증가 없이 안전 병합.
  - 기록 후 outbox 문서 삭제.
  - 버킷 크기 초과 시 시간 버킷(overflow) 1회 자동 재시도 (F34).
  - 어떠한 존재 확인 분기 없이 트랜잭션 직접 호출.
- `relayPendingOutbox(db, cc, { limit })`:
  - `created_at` 오름차순으로 대기 중인 outbox 문서를 가져와 순차 릴레이.

### (3) accessLogSeal.ts sealDay 반환 타입 및 트랜잭션 실제 연결 (attempt 3)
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
- **sealDay의 sealDayCommitInTx 실제 호출**:
  - `sealDay`가 트랜잭션 밖 `sRef.create`를 제거하고, outbox 사전검사 → digest → WORM → `sealDayCommitInTx(db, cc, day, sum, worm.logId)`를 직접 호출하여 결과를 반환하도록 구현.
  - 트랜잭션 내에서 outbox 0건 재확인 + 버킷 digest 재확인 후 일치할 때만 봉인 문서 `tx.create` 수행.
  - outbox 잔존 시 `{ day, skipped: 'OUTBOX_PENDING' }`, digest 불일치 시 `{ day, skipped: 'CHANGED' }` 반환.
- **기존 `accessLogSeal.test.ts` 가짜 db 보강**:
  - `makeDb` 목에 `runTransaction: async (cb) => cb(txMock)` 추가 (get, create, set, delete 메모리 저장소 연동).
  - 기존 it 및 expect(단언 30개)의 추가/삭제/변경 0건으로 유지하며 기존 테스트 100% 통과.

### (4) minutely-dispatcher/route.ts 순서 보장
- `access-log-seal/route.ts`와 동일하게 `Companies` 컬렉션에서 `status !== 'PURGED'`인 회사 목록을 조회하여, 일일 봉인(`accessLogSeal`) 호출 바로 직전에 `relayPendingOutbox(db, cc)`를 실행하도록 배치.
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
- `src/lib/audit/accessLogSeal.outbox.test.ts` (4개 테스트 PASS):
  - outbox 1건 존재 시 WORM 및 봉인 생성 차단(OUTBOX_PENDING), 0건 시 봉인 생성
  - 봉인과 relay 경쟁(두 순서 모두) 시 봉인된 날짜 버킷 변경 0 및 verifyDay OK 유지
  - `sealDayCommitInTx`: outbox 잔존 시 OUTBOX_PENDING, digest 불일치 시 CHANGED, 일치 시 커밋 성공 검증
- `src/lib/audit/accessLogSeal.test.ts` (5개 테스트 PASS, expect 30개 무수정 통과):
  - 기존 봉인/검증/퍼지/이상징후 단언 전수 통과
- `src/app/api/cron/minutely-dispatcher/route.outboxOrder.test.ts` (2개 테스트 PASS):
  - 디스패처에서 relayPendingOutbox가 accessLogSeal보다 먼저 실행됨을 단언
  - relayPendingOutbox 실패 시에도 accessLogSeal 계속 실행 확인
- 전체 vitest: 42개 파일, 200개 테스트 ALL PASS.

---

## 3. 수정 및 생성 파일 목록 (owns 대조)

| 파일 경로 | 작업 구분 | 줄 수 (≤200) | owns 일치 |
|---|---|---|---|
| `src/lib/audit/accessLogBucket.ts` | 신규 생성 | 58줄 | OK |
| `src/lib/audit/accessLog.ts` | 수정 | 162줄 | OK |
| `src/lib/audit/accessOutbox.ts` | 신규 생성 | 162줄 | OK |
| `src/lib/audit/accessLogSeal.ts` | 수정 | 184줄 | OK |
| `src/lib/audit/accessLogSeal.test.ts` | 수정(가짜 db 보강) | 155줄 | OK |
| `src/app/api/cron/minutely-dispatcher/route.ts` | 수정 | 152줄 | OK |
| `src/lib/audit/accessOutbox.test.ts` | 신규 생성 | 196줄 | OK |
| `src/lib/audit/accessLogSeal.outbox.test.ts` | 신규 생성 | 183줄 | OK |
| `src/app/api/cron/minutely-dispatcher/route.outboxOrder.test.ts` | 신규 생성 | 88줄 | OK |
| `REPORT_SEC-2.md` | 신규 생성/갱신 | 115줄 | OK |

*owns 범위 외 파일은 전혀 수정되지 않았습니다.*
