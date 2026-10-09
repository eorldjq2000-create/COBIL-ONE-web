---
intent: SEC-1b — 배차·운임 보안 조각. 외부인(기사)용 API 의 요청 횟수 제한을 "키 묶음 전부-또는-없음"으로 만든다 — Upstash 가 있으면 Lua 1회, 없거나 오류면 Firestore 대체 카운터(한 트랜잭션), 회사 하루 키는 샤드 10개 근사, 대체 트랜잭션이 끝내 실패하면 그 요청만 429 BUSY(키 소모 0), 기사 IP 는 플랫폼 헤더만 믿고 모르면 null. 기존 내부용 checkRateLimit 은 그대로 둔다. 설계 원문 A:/안티그래비티/코빌원/_next/design/배차운임/기능명세.md — D16(74행), RateLimitBuckets(107행), §4 요청 제한 행(452행), §9 시험 rateLimitStrict·rateLimitFirestore.emu·driverClientIp 행, §11 SEC-1b 행(594행), §11-1 SEC-1b ①②③(626~628행).
risk: high
owns:
  - src/lib/rateLimitStrict.ts
  - src/lib/rateLimitStrict.test.ts
  - src/lib/rateLimitFirestore.ts
  - src/lib/rateLimitFirestore.test.ts
  - src/lib/rateLimitShards.ts
  - src/lib/rateLimitShards.test.ts
  - src/lib/dispatch/driverClientIp.ts
  - src/lib/dispatch/driverClientIp.test.ts
  - tests/emu/rateLimitFirestore.emu.test.ts
  - vitest.ratelimit-emu.config.mts
  - package.json
  - REPORT_SEC-1b.md
owns_source: 클로드 확인(10-09, main 9c8ccdec) — 기존 src/lib/rateLimit.ts(내부용, Upstash `@upstash/ratelimit` slidingWindow + 메모리 폴백 — **수정 금지**, Redis 클라이언트 만드는 방식만 참고: `UPSTASH_REDIS_REST_URL`·`UPSTASH_REDIS_REST_TOKEN`, `new Redis({url, token})`). 규칙 에뮬레이터 설정 선례 vitest.rules.config.mts(environment node, include tests/rules/**, timeout 30000, alias @ → src)와 package.json 20행 `"test:rules": "firebase emulators:exec --only firestore --project demo-cobil-rules \"vitest run --config vitest.rules.config.mts\""`. 엄격 트랜잭션 목 src/lib/billing/testing/strictTx.ts `createStrictTx`. src/lib/dispatch/ 에 SEC-1a·SEC-3 파일 있음(수정 금지).
verify: node scripts/harness/error-leak-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/rateLimitStrict.ts src/lib/rateLimitFirestore.ts src/lib/rateLimitShards.ts src/lib/dispatch/driverClientIp.ts tests/emu && npx vitest run src/lib/rateLimitStrict.test.ts src/lib/rateLimitFirestore.test.ts src/lib/rateLimitShards.test.ts src/lib/dispatch/driverClientIp.test.ts && node scripts/harness/line-guard.mjs && node -e "const p=require('./package.json');if(!p.scripts['test:ratelimit-emu'])process.exit(1);const s=require('fs').readFileSync('src/lib/rateLimitStrict.ts','utf8');if(/\.limit\(|slidingWindow|typeof [^ ]+ === 'function'/.test(s)){console.error('키별 limit 호출 또는 대체 경로');process.exit(1)}console.log('OK')"
attempt: 1
open:
  - none
---

# SEC-1b — 기사 API 요청 제한(전부-또는-없음)

포그라운드로만. 하위 에이전트 금지. BOM 금지. push·금고 접근 금지. 테스트 환경 감지 분기 금지. **npm install 금지**(이미 설치된 @upstash/redis 만). 기존 파일 수정 금지 — 예외: package.json 의 scripts 에 **`test:ratelimit-emu` 1줄 추가만**. 파일당 200줄 이하. `typeof x === 'function'` 대체 경로·가짜 결과 대입 금지(목은 시험 파일 안에서만). 에뮬레이터 시험은 **작성만** — 실행은 클로드(Java·에뮬레이터 필요).

## 필수 조건(설계 §11-1 SEC-1b — 문장 그대로, 검수는 이 문장 단위)
① `checkRateLimitStrict(keys)` 는 키 묶음을 전부-또는-없음으로 처리한다. Upstash 경로는 `redis.eval` 한 번(모든 키를 읽어 하나라도 `>= limit` 이면 아무것도 바꾸지 않고 거부, 아니면 전부 `INCR` + `PEXPIRE`)이며 `@upstash/ratelimit` 의 키별 `limit()` 를 순차로 부르지 않는다. Firestore 대체 경로는 한 트랜잭션에서 묶음의 버킷 문서를 전부 읽고, 하나라도 `count >= limit` 이면 쓰기 0 으로 거부, 아니면 전부 +1 한다.
② 회사 하루 키(`drv:otp:cc:{cc}`)는 묶음에 넣지 않는다. 묶음 판정 전에 샤드 10개(`…_s0`~`…_s9`) 합을 트랜잭션 밖에서 읽어 한도 이상이면 거부(쓰기 0)하고, 묶음이 통과한 뒤에만 무작위 샤드 1개를 `FieldValue.increment(1)` 한다(근사 — 초과량 ≤ 동시 요청 수).
③ 대체 트랜잭션이 재시도 끝에 실패하면 그 요청 전체를 429 `RATE_LIMIT_BUSY`(키 소모 0)로 끝낸다. 에뮬레이터 시험 `tests/emu/rateLimitFirestore.emu.test.ts`(30 동시 → 허용 수 정확·`RATE_LIMIT_BUSY` ≤ 2, 거부 요청의 앞 키 소모 0, 샤드 100 동시 합 = 100)를 `npm run test:ratelimit-emu` 로 추가하고, 클로드가 verify 에서 직접 실행한다.

## 파일별
1. **rateLimitFirestore.ts** `checkBucketsInTx(db, keys: {key, limit, windowSec}[], nowMs)` → `{ok:true} | {ok:false, code:'RATE_LIMITED', key} | {ok:false, code:'RATE_LIMIT_BUSY'}`. 버킷 문서 = `RateLimitBuckets/{sha256(key) 앞 32자}_{창 시작 epoch 초}`, 필드 `count`·`limit`·`expires_at`(창 끝 + 1일). 키 원문 저장 금지. db 는 주입(시험은 createStrictTx 로 감싼 목).
2. **rateLimitShards.ts** `readCompanyDayShards(db, cc, dayKst)` → 합계, `incrementRandomShard(db, cc, dayKst, rand = Math.random)` → 샤드 문서 `…_s{0..9}` 하나에 `FieldValue.increment(1)`. 샤드 문서 ID 도 sha256 기반.
3. **rateLimitStrict.ts** `checkRateLimitStrict(keys, opts?: {companyDayKey?: {cc, dayKst, limit}, nowMs, redis?, db?})` — redis 가 있으면 Lua 1회(`redis.eval(script, keys, [limits…, windowMs…])`, 스크립트는 이 파일 상수), Redis 예외면 Firestore 대체로(메모리 후퇴 없음, 503 없음). companyDayKey 는 ② 순서대로. 반환 `{allowed:boolean, code?, retryAfterSec?}`(BUSY 면 retryAfterSec 2). Redis·db 기본값은 호출부(SEC-4)가 넘긴다 — 이 파일에서 환경변수 읽기는 `getStrictRedis()` 한 함수에만(rateLimit.ts 방식).
4. **driverClientIp.ts** `driverClientIp(headers: Headers): string | null` — `x-vercel-forwarded-for` 첫 값 → `x-real-ip` → 없으면 null. **`x-forwarded-for` 는 믿지 않는다.** `'unknown'` 문자열 반환 금지. IPv4·IPv6 형식 검사(아니면 null).
5. **vitest.ratelimit-emu.config.mts**: vitest.rules.config.mts 를 복제해 include 만 `tests/emu/**/*.emu.test.ts`. **package.json scripts** 에 `"test:ratelimit-emu": "firebase emulators:exec --only firestore --project demo-cobil-ratelimit \"vitest run --config vitest.ratelimit-emu.config.mts\""` 1줄.
6. **tests/emu/rateLimitFirestore.emu.test.ts**: ③ 의 시나리오 전부(FIRESTORE_EMULATOR_HOST 의 Admin SDK, 프로젝트 demo-cobil-ratelimit).

## 시험(단위, §9 rateLimitStrict·driverClientIp 행 그대로)
- rateLimitStrict.test.ts: Upstash 환경 없음 → Firestore 판정(허용·거부) / Redis 예외 → 대체로 판정 / 키 3개 중 마지막만 한도 → 거부 + 세 버킷 count 그대로 / 전부 여유 → 세 버킷 +1, 트랜잭션 1회 안에서 읽기 3·쓰기 3(엄격 tx 목) / Upstash 경로 `eval` 1회·`limit` 호출 0 / 회사 샤드 합 = 한도 → 거부·묶음 쓰기 0 / 샤드 합 < 한도 → 묶음 통과 뒤 increment 1회 / 대체 트랜잭션 끝내 실패 → BUSY·키 소모 0 / 창 경계(끝 1ms 전 같은 문서, 후 새 문서) / IP null 이면 IP 키 호출 0.
- rateLimitFirestore.test.ts·rateLimitShards.test.ts: 문서 ID 에 키 원문 없음, expires_at, 샤드 인덱스 0~9 범위.
- driverClientIp.test.ts: vercel 헤더 우선 / `x-forwarded-for: 1.2.3.4` 만 → null / 헤더 전무 → null / 이상한 값(`abc`, `1.2.3.4, 5.6.7.8` 은 첫 값) / IPv6.

## 마무리
verify 전체 → 커밋 `git -c core.hooksPath=/dev/null commit -m "feat(dispatch): SEC-1b 기사 API 요청 제한 전부-또는-없음(Upstash Lua 1회·Firestore 대체 한 트랜잭션·회사 샤드 근사·BUSY 429) + 플랫폼 헤더 IP + 에뮬레이터 경합 시험(실행은 클로드)"`. REPORT_SEC-1b.md 에 필수 조건 ①②③ 충족 근거(파일:줄)·verify 끝 10줄.

## 금지
owns 밖 수정(src/lib/rateLimit.ts 포함), package.json 의 scripts 1줄 외 변경, npm install, 메모리 후퇴, 키 원문 저장, push, 금고 접근.
