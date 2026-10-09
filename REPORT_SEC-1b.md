# SEC-1b 완료 보고서

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/rateLimitStrict.ts` (신규, 149줄)
- `src/lib/rateLimitStrict.test.ts` (신규, 148줄)
- `src/lib/rateLimitFirestore.ts` (신규, 97줄)
- `src/lib/rateLimitFirestore.test.ts` (신규, 145줄)
- `src/lib/rateLimitShards.ts` (신규, 80줄)
- `src/lib/rateLimitShards.test.ts` (신규, 89줄)
- `src/lib/dispatch/driverClientIp.ts` (신규, 29줄)
- `src/lib/dispatch/driverClientIp.test.ts` (신규, 68줄)
- `tests/emu/rateLimitFirestore.emu.test.ts` (신규, 94줄)
- `vitest.ratelimit-emu.config.mts` (신규, 20줄)
- `package.json` (수정: `test:ratelimit-emu` 1줄 추가)
- `REPORT_SEC-1b.md` (이 보고서)

모든 파일이 200줄 이하이며, BOM 없이 UTF-8로 작성되었습니다.

---

## 2. 필수 조건 충족 근거

### ① 키 묶음 전부-또는-없음 처리
- **Upstash Lua 1회 실행**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L5-L27) 상수 `LUA_STRICT_RATE_LIMIT` 정의 및 [lines 87-107](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L87-L107)에서 `redis.eval` 1회 호출. `@upstash/ratelimit`의 개별 `limit()` 호출 일체 배제.
- **Firestore 대체 트랜잭션 전부-또는-없음**: [`src/lib/rateLimitFirestore.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L40-L97)의 `checkBucketsInTx`에서 모든 버킷 읽기를 선행([lines 53-57](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L53-L57)), 하나라도 `count >= limit`이면 쓰기 0으로 거부([lines 60-68](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L60-L68)), 모두 여유 있을 때만 전부 +1 쓰기([lines 71-82](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitFirestore.ts#L71-L82)).

### ② 회사 하루 키 샤드 10개 근사
- **묶음 판정 전 샤드 10개 합 조회**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L70-L79)에서 묶음 평가 전 `readCompanyDayShards` 호출, 한도 이상이면 쓰기 0으로 거부.
- **샤드 10개 조회 및 문서 ID**: [`src/lib/rateLimitShards.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.ts#L19-L52) `getCompanyDayShardDocId`(`RateLimitBuckets/${sha256(drv:otp:cc:{cc})}_${dayStartSec}_s{0..9}`), `readCompanyDayShards`에서 트랜잭션 밖 10개 합산.
- **묶음 통과 후 무작위 샤드 1개 증가**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L101-L103) (Redis 통과 시) 및 [lines 126-128](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L126-L128) (Firestore 통과 시)에서 `incrementRandomShard` 호출. [`src/lib/rateLimitShards.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitShards.ts#L57-L79) `incrementRandomShard`는 `FieldValue.increment(1)`과 `{ merge: true }` 적용.

### ③ 대체 트랜잭션 경합 실패 시 429 BUSY (키 소모 0) 및 에뮬레이터 시험
- **429 BUSY 반환**: [`src/lib/rateLimitStrict.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/src/lib/rateLimitStrict.ts#L120-L123) 대체 트랜잭션 실패 시 `{ allowed: false, code: 'RATE_LIMIT_BUSY', retryAfterSec: 2 }` 반환.
- **에뮬레이터 시험 작성**: [`tests/emu/rateLimitFirestore.emu.test.ts`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts) 작성.
  - 30 동시 요청 -> 정확한 허용 수 및 `RATE_LIMIT_BUSY` <= 2 ([lines 21-47](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts#L21-L47))
  - 거부 요청의 앞 키 소모 0 ([lines 49-74](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts#L49-L74))
  - 샤드 100 동시 합 = 100 ([lines 76-88](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/tests/emu/rateLimitFirestore.emu.test.ts#L76-L88))
- **스크립트 추가**: [`package.json`](file:///A:/안티그래비티/코빌원/MY-DB-sec-1b/package.json#L21)에 `"test:ratelimit-emu": "firebase emulators:exec --only firestore --project demo-cobil-ratelimit \"vitest run --config vitest.ratelimit-emu.config.mts\""` 등록 완료.

---

## 3. verify 실행 결과 (exit code 0)

```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-sec-1b

 Test Files  4 passed (4)
      Tests  30 passed (30)
   Start at  21:26:24
   Duration  591ms (transform 108ms, setup 0ms, import 816ms, tests 50ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

Exit code: 0
