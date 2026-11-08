# PGR12-EGRESS 구현 및 검증 보고서 (REPORT_PGR12-EGRESS.md)

- **일자**: 2026-11-08
- **계약**: `a:/lanes/pgr12-egress/PLAN.md` (PGR12-EGRESS)
- **목적**: 개인정보·비밀값이 의도치 않게 외부로 유출되지 않도록 구조적으로 방어 (사장님 11-08 "보안의 기본", AGENTS.md §0, .agents/rules/common-security.md §12). 새 서버(`src/server`)의 외부 호출을 단일 공용 송신 함수(`src/server/outbound/send.ts`)로 일원화하고(허용 호스트 검증, 개인정보 마스킹, 송신 감사 로그 기록), Sentry 오류 보고 설정에서 PII 및 인증정보를 정화.

---

## 1. 실패 먼저 기록 (TDD Red)

작업 착수 시 `src/server/outbound/*.test.ts`에 실패하는 테스트를 먼저 작성하고 포그라운드로 실행하여 기대한 실패를 확인했습니다.

```
 RUN  v4.1.12 A:/lanes/pgr12-egress

 ❯ src/server/outbound/send.test.ts (0 test)
 ❯ src/server/outbound/sentry.test.ts (0 test)
 ❯ src/server/outbound/staticCheck.test.ts (1 test | 1 failed) 49ms
     × src/server 내에서 outbound 모듈 밖에서 직접 fetch( 를 호출하는 파일이 없어야 한다 48ms

⎯⎯⎯⎯⎯⎯ Failed Suites 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/outbound/send.test.ts [ src/server/outbound/send.test.ts ]
Error: Cannot find module './send' imported from A:/lanes/pgr12-egress/src/server/outbound/send.test.ts

 FAIL  src/server/outbound/sentry.test.ts [ src/server/outbound/sentry.test.ts ]
Error: Cannot find module './sentry' imported from A:/lanes/pgr12-egress/src/server/outbound/sentry.test.ts

⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/outbound/staticCheck.test.ts > Static Outbound Enforcement > src/server 내에서 outbound 모듈 밖에서 직접 fetch( 를 호출하는 파일이 없어야 한다
AssertionError: src/server 내부에서 직접 fetch()를 호출하는 파일이 발견되었습니다. src/server/outbound 공용 함수를 사용해야 합니다:
  src/server/fx/koreaExim.ts:62 -> const res = await fetch(url, {
  src/server/realtime/broadcast.ts:37 -> const res = await fetch(endpoint, {
  src/server/storage/r2.ts:33 -> const response = await fetch(url, {

 Test Files  3 failed (3)
      Tests  1 failed (1)
```

---

## 2. 허용 호스트(Allowlist) 목록 및 검증 규격 (`src/server/outbound/hosts.ts`)

- **코드 상수 허용 호스트**:
  - `www.koreaexim.go.kr`
  - `koreaexim.go.kr`
- **패턴 허용 호스트**:
  - Cloudflare R2 스토리지 호스트: `^[a-zA-Z0-9-]+\.r2\.cloudflarestorage\.com$`
- **환경변수 기반 동적 허용 호스트**:
  - Supabase: `process.env.SUPABASE_URL`, `process.env.NEXT_PUBLIC_SUPABASE_URL` 의 호스트명
  - 한국수출입은행 API Base: `process.env.KOREAEXIM_API_BASE` 의 호스트명
  - 추가 허용 목록 env: `process.env.ALLOWED_OUTBOUND_HOSTS` (쉼표 구분)
- **테스트/개발 환경 허용 호스트**:
  - `process.env.NODE_ENV === 'test' || process.env.VITEST === 'true' || process.env.NODE_ENV === 'development'` 시 `127.0.0.1`, `localhost`
- **동작**:
  - 허용 목록 밖 호스트로의 송신 시도시 `OUTBOUND_BLOCKED_HOST` 에러를 즉시 발생시키며 네트워크 호출을 0회로 원천 차단.

---

## 3. 개인정보 마스킹 규칙 및 허용 키 정책 (`src/server/outbound/mask.ts`)

- **허용 목록(Allowlist) 원칙**:
  - 블랙리스트 방식 금지: 호출부가 `allowedKeys`로 명시한 키만 원문 그대로 통과.
  - 명시되지 않은 모든 키의 값은 PII 탐지 정규식을 거쳐 자동으로 마스킹(`*`).
- **탐지 및 마스킹 대상**:
  - **주민등록번호(RRN)**: `\b\d{6}-[1-8]\d{6}\b` -> `******-*******`
  - **신용카드번호**: `\b(?:\d{4}[-\s]?){3}\d{1,4}\b|\b\d{14,19}\b` -> `****-****-****-****`
  - **이메일 주소**: `[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}` -> `***@***.***`
  - **전화번호**: `\b01[0-9][-\s]?\d{3,4}[-\s]?\d{4}\b|\b0[2-8][0-9]?[-\s]?\d{3,4}[-\s]?\d{4}\b` -> `***-****-****`
  - **계좌번호**: `(?:계좌|acc(?:ount)?\.?)\s*[:#]?\s*([0-9-]{10,20})` -> `***-***-******`
- **바이너리 본문**:
  - `Uint8Array`, `ArrayBuffer`, `Buffer` 등 파일 업로드(R2) 바이너리는 본문 변형 없이 그대로 전송하며, 호스트 검증 및 송신 감사 로그만 기록.
- **송신 감사 기록 (`src/server/outbound/audit.ts`)**:
  - `host`, `path`, `method`, `byteLength`, `maskedCount`, `status`, `durationMs`만 기록.
  - 본문(payload)과 Authorization, Cookie, API Key 등 헤더 값은 절대 기록하지 않음.

---

## 4. 교체한 호출부 3곳 전후 비교

### 1) 한국수출입은행 환율 수집 (`src/server/fx/koreaExim.ts`)
- **이전**:
  ```typescript
  const res = await fetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  });
  ```
- **이후**:
  ```typescript
  import { safeFetch } from '../outbound';
  ...
  const res = await safeFetch(url, {
    method: 'GET',
    signal: AbortSignal.timeout(10000),
  });
  ```

### 2) Supabase Realtime 브로드캐스트 (`src/server/realtime/broadcast.ts`)
- **이전**:
  ```typescript
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ messages }),
    signal: AbortSignal.timeout(5000),
  });
  ```
- **이후**:
  ```typescript
  import { safeFetch } from '../outbound';
  ...
  const res = await safeFetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: cfg.serviceKey,
      Authorization: `Bearer ${cfg.serviceKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ messages }),
    allowedKeys: ['messages', 'topic', 'event', 'payload', 'private', 'resource_type', 'resource_id', 'change_kind', 'event_version', 'channel_version'],
    signal: AbortSignal.timeout(5000),
  });
  ```

### 3) Cloudflare R2 스토리지 (`src/server/storage/r2.ts`)
- **이전**:
  ```typescript
  const response = await fetch(url, {
    method, headers, body: body === undefined ? undefined : new Uint8Array(body),
    signal: AbortSignal.timeout(10_000), redirect: 'error',
  });
  ```
- **이후**:
  ```typescript
  import { safeFetch } from '../outbound';
  ...
  const response = await safeFetch(url, {
    method, headers, body: body === undefined ? undefined : new Uint8Array(body),
    signal: AbortSignal.timeout(10_000), redirect: 'error',
  });
  ```

---

## 5. Sentry 설정 및 오류 보고 PII 제거 (`sentry.*.config.ts`, `src/server/outbound/sentry.ts`)

- `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`:
  - `sendDefaultPii: false` 명시 설정.
  - `beforeSend`: `sanitizeSentryEvent` 호출.
  - `beforeBreadcrumb`: `sanitizeSentryBreadcrumb` 호출.
  - `beforeSendTransaction`: `sanitizeSentryTransaction` 호출.
  - 화면용 설정(`sentry.client.config.ts`)은 서버 비밀값을 일체 import하지 않고 순수 정화 유틸만 참조.
  - 정화 내용:
    - 요청 본문(`request.data`), 쿠키(`request.cookies`) 원천 삭제
    - `authorization`, `cookie`, `proxy-authorization`, `x-api-key`, `apikey`, `service-key` 헤더 삭제
    - 사용자 정보(`user.ip_address`, `user.email`) 원천 삭제
    - 메시지, extra, breadcrumbs 내 주민번호, 카드번호, 전화번호, 계좌 등 자동 마스킹.

---

## 6. 시험 결과 및 검증 수치

모든 검증은 포그라운드로만 실행되었습니다:

1. **타입스크립트 검증 (`npx tsc --noEmit -p .`)**:
   - `exit code 0` (0 error)
2. **신규 outbound 단위 및 정적 검사 (`npx vitest run src/server/outbound`)**:
   - 3개 테스트 파일, 10개 테스트 모두 PASS
     - `send.test.ts`: 허용목록 차단(네트워크 0회), JSON PII 마스킹, allowedKeys 허용목록 방식 검증, 바이너리 보존 및 감사로그, 헤더/본문 누출 방지
     - `sentry.test.ts`: 요청본문/쿠키/Auth 삭제, IP/이메일 삭제, PII 마스킹, Breadcrumb 정화
     - `staticCheck.test.ts`: `src/server` 내 outbound 밖 직접 `fetch(` 호출 0건 검증
3. **기존 연관 서버 및 PG 테스트**:
   - `npx vitest run src/server/storage`: 1개 파일, 3개 테스트 PASS
   - `npx vitest run -c vitest.pg.config.mts tests/pg/pgr4_h_r2.test.ts tests/pg/pgr2d_signal.test.ts tests/pg/pgr2d_fx.test.ts tests/pg/pgr2g_fx_null.test.ts`: 4개 파일, 18개 테스트 PASS
4. **하네스 가드 검증**:
   - `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0개, 기준선 0 유지)
   - `node scripts/harness/secret-guard.mjs`: PASS (미허용 시크릿 발견: 0건)
   - `git diff --quiet HEAD -- db scripts src/lib src/app`: PASS (범위 밖 디렉터리 수정 0건)

---

## 7. 옛 `src/lib` 송신 지점 목록 (이번 범위 밖, 향후 이전 시 공용 함수로 교체 대상)

`git grep -n "fetch(" src/lib` 추출 결과 (총 19건):

```text
src/lib/ai/firecrawl.ts:25:    const response = await fetch('https://api.firecrawl.dev/v2/scrape', {
src/lib/ai/firecrawl.ts:34:      const v1Res = await fetch('https://api.firecrawl.dev/v1/scrape', {
src/lib/apiClient.ts:56:  const response = await fetch(url, {
src/lib/codef/codefClient.ts:85:    res = await fetch(CODEF_OAUTH_URL, {
src/lib/codef/codefClient.ts:146:  const doFetch = async (t: string) => fetch(`${host}${endpoint}`, {
src/lib/fetchWithTimeout.ts:19:    const response = await fetch(url, {
src/lib/finance/taxInvoice/hometaxPopbillTransport.ts:80:    const res = await options.fetch(`${HOMETAX_POPBILL_HOSTS.AUTH}/${serviceId}/Token`, {
src/lib/finance/taxInvoice/hometaxPopbillTransport.ts:115:        const res = await options.fetch(`${apiHost}${args.path}`, {
src/lib/finance/taxInvoice/issueFlow/providerGate.server.ts:15:  const factory = createPopbill ?? makeCreatePopbill({ fetch: (url, init) => fetch(url, init), nowMs: () => Date.now() });
src/lib/finance/taxInvoice/popbillTransport.ts:87:      const res = await options.fetch(`${POPBILL_HOSTS.AUTH}/${serviceId}${PATHS.TOKEN_SUFFIX}`, {
src/lib/finance/taxInvoice/popbillTransport.ts:145:        const res = await options.fetch(`${apiHost}${args.path}`, {
src/lib/hr/koreaHolidayApi.ts:34:    const res = await fetch(url);
src/lib/logger.ts:23:  fetch('/api/system/error-logs', {
src/lib/portal/client/portalApi.ts:55:  const res = await fetch(path, {
src/lib/scm/carriers/dhl.ts:27:    const res = await fetch(`https://api-eu.dhl.com/track/shipments?trackingNumber=${trackingNumber}`, {
src/lib/scm/carriers/fedex.ts:20:    const res = await fetch("https://apis.fedex.com/track/v1/trackingnumbers", {
src/lib/v2/client.ts:61:  const response = await fetch(path, { ...request, method, headers });
src/lib/verify-firebase-token.ts:19:  const res = await fetch(
src/lib/weather.ts:22:    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
```

---

## 8. 결론 및 산출물 파일 요약

- `src/server/outbound/hosts.ts`: 허용 호스트(코드 상수, R2 패턴, 동적 env, 테스트 루프백) 검증기 (89줄)
- `src/server/outbound/mask.ts`: PII 자동 마스킹 및 호출부 allowlist 키 통과 필터 (101줄)
- `src/server/outbound/audit.ts`: 헤더/본문 값 누출 없는 송신 감사 로거 (55줄)
- `src/server/outbound/send.ts`: 전사 공용 안전 송신 함수 `safeFetch` (112줄)
- `src/server/outbound/sentry.ts`: Sentry 이벤트/트랜잭션/Breadcrumb PII 정화기 (115줄)
- `src/server/outbound/index.ts`: 모듈 export (5줄)
- `src/server/outbound/send.test.ts`: 단위 테스트 (138줄)
- `src/server/outbound/sentry.test.ts`: Sentry 정화 테스트 (80줄)
- `src/server/outbound/staticCheck.test.ts`: `src/server` 내 outbound 외 직접 fetch 차단 정적 검증 (75줄)
- `src/server/fx/koreaExim.ts`: 공용 `safeFetch`로 교체 완료 (115줄)
- `src/server/realtime/broadcast.ts`: 공용 `safeFetch`로 교체 완료 (56줄)
- `src/server/storage/r2.ts`: 공용 `safeFetch`로 교체 완료 (58줄)
- `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`: `sendDefaultPii: false` 및 마스킹 적용 완료 (각 30줄 내외)
- 모든 신규/수정 파일은 200줄 래칫 가드를 100% 충족하며, `owns` 범위를 철저히 준수했습니다.
