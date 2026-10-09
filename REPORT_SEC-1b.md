# SEC-1b 완료 보고서 (Attempt 2)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts) (신규, 150줄)
- [`src/lib/rateLimitStrict.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.test.ts) (신규, 163줄)
- [`src/lib/rateLimitFirestore.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts) (신규, 129줄)
- [`src/lib/rateLimitFirestore.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.test.ts) (신규, 162줄)
- [`src/lib/rateLimitShards.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.ts) (신규, 80줄)
- [`src/lib/rateLimitShards.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.test.ts) (신규, 89줄)
- [`src/lib/dispatch/driverClientIp.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/dispatch/driverClientIp.ts) (신규, 29줄)
- [`src/lib/dispatch/driverClientIp.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/dispatch/driverClientIp.test.ts) (신규, 68줄)
- [`tests/emu/rateLimitFirestore.emu.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts) (신규, 94줄)
- [`vitest.ratelimit-emu.config.mts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/vitest.ratelimit-emu.config.mts) (신규, 20줄)
- [`package.json`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/package.json) (수정: `test:ratelimit-emu` 1줄 추가)
- [`REPORT_SEC-1b.md`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/REPORT_SEC-1b.md) (이 보고서)

모든 파일이 200줄 이하이며, BOM 없이 UTF-8로 작성되었습니다.

---

## 2. 필수 조건 충족 근거 (설계 §11-1 SEC-1b)

### ① 키 묶음 전부-또는-없음 처리
- **Upstash Lua 1회 실행**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L5-L27) 상수 `LUA_STRICT_RATE_LIMIT` 정의 및 [lines 102-121](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L102-L121)에서 `redis.eval` 1회 호출. `@upstash/ratelimit`의 개별 `limit()` 호출 일체 배제.
- **Firestore 대체 트랜잭션 전부-또는-없음**: [`src/lib/rateLimitFirestore.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L68-L128)의 `checkBucketsInTx`에서 비트랜잭션 fallback 경로를 완전히 배제하고 항상 `db.runTransaction(runLogic, { maxAttempts: 10 })`([line 122](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L122))으로 실행. 모든 버킷 읽기를 선행([lines 81-85](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L81-L85)), 하나라도 `count >= limit`이면 쓰기 0으로 거부([lines 88-96](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L88-L96)), 모두 여유 있을 때만 전부 +1 쓰기([lines 99-110](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L99-L110)).

### ② 회사 하루 키 샤드 10개 근사
- **묶음 판정 전 샤드 10개 합 조회**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L83-L91)에서 묶음 평가 전 `readCompanyDayShards` 호출, 한도 이상이면 쓰기 0으로 거부.
- **샤드 10개 조회 및 문서 ID**: [`src/lib/rateLimitShards.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.ts#L21-L54) `getCompanyDayShardDocId`(`RateLimitBuckets/${sha256(drv:otp:cc:{cc})}_${dayStartSec}_s{0..9}`), `readCompanyDayShards`에서 트랜잭션 밖 10개 합산.
- **묶음 통과 후 무작위 샤드 1개 증가**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L112-L115) (Redis 통과 시) 및 [lines 142-145](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L142-L145) (Firestore 통과 시)에서 `incrementRandomShard` 호출. [`src/lib/rateLimitShards.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.ts#L59-L80) `incrementRandomShard`는 `FieldValue.increment(1)`과 `{ merge: true }` 적용.

### ③ 대체 트랜잭션 경합 실패 시 429 BUSY (키 소모 0) 및 에뮬레이터 시험
- **경합 완화 및 BUSY 엄격화**:
  - 트랜잭션 시작 전 0~25ms 무작위 대기(`opts?.jitter` 주입 가능, 기본값 `Math.random() * 25`): [`src/lib/rateLimitFirestore.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L75-L79).
  - 재시도 최대 10회 적용: `maxAttempts: 10` ([line 122](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L122)).
  - BUSY 판정은 재시도 소진(ABORTED 계열 code 10 또는 'aborted')일 때만 반환하고, 권한/네트워크 등 그 밖의 예외는 그대로 re-throw: [`src/lib/rateLimitFirestore.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L42-L63, #L123-L127).
  - `checkRateLimitStrict`에서 BUSY 시 429 대응 `{ allowed: false, code: 'RATE_LIMIT_BUSY', retryAfterSec: 2 }` 반환: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L136-L138).
- **에뮬레이터 시험 작성 및 상태**: [`tests/emu/rateLimitFirestore.emu.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts) 작성 완료 (단언 무변경).
  - 에뮬레이터 실행: **실행 불가** (Java 및 Firebase 에뮬레이터 환경 필요 — 클로드 실행 대기).
- **스크립트 추가**: [`package.json`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/package.json#L21)에 `"test:ratelimit-emu": "firebase emulators:exec --only firestore --project demo-cobil-ratelimit \"vitest run --config vitest.ratelimit-emu.config.mts\""` 등록 완료.

---

## 3. verify 실행 결과 (exit code 0)

```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-1b

 Test Files  4 passed (4)
      Tests  32 passed (32)
   Start at  21:40:48
   Duration  670ms (transform 154ms, setup 0ms, import 924ms, tests 64ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

Exit code: 0
