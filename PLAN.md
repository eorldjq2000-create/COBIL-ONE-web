---
intent: "PGR90-CRONWORKER: v2 예약 작업 6개(지금은 아무도 부르지 않음)를 Cloudflare Worker 예약 실행기에서 POST + x-cron-secret 으로 부르게 한다. Vercel 무료 요금제는 크론이 하루 1번뿐이라 결제 대사(10분)·실시간 신호(1분)를 못 돌리고, 코빌원은 Cloudflare 로 이전할 계획이라 Vercel 크론에 새로 기대지 않는다. 배포(wrangler deploy·비밀 등록)는 이 계약 밖 — 사장님 승인 뒤 따로"
risk: medium
base: aa23c7f3
owns:
  - src/server/cron/v2CronSchedule.ts
  - src/server/cron/v2CronSchedule.test.ts
  - workers/cron-trigger/index.ts
  - workers/cron-trigger/wrangler.toml
  - REPORT_PGR90-CRONWORKER.md
owns_source: "클로드 조사(aa23c7f3, 원문 A:/lanes/_drafts/PGR90-DEPLOY/FACTS.md). v2 예약 라우트 6개는 src/app/api/v2/cron/{fx-collect,module-backfill,payment-reconcile,realtime-dispatch,subscription-renewal,token-lot-expiry}/route.ts 이고 전부 POST 만, 인증은 src/server/cron/requireCronSecret.ts:9-25 의 x-cron-secret 헤더. 라우트·인증 코드는 바꾸지 않으므로 owns 는 새 파일 4개 + 보고서뿐이다. vercel.json 은 건드리지 않는다."
tests_checked:
  - "새 파일만 만든다. 기존 시험 중 v2 예약 라우트를 부르는 것은 바뀌지 않는 라우트를 그대로 부른다. 루트 vitest 는 src/**/*.test.ts 만 돌리므로(vitest.config.mts:10) 새 시험은 src/server/cron/ 에 둔다. 루트 tsconfig 는 src/**·*.mts 만 보므로(tsconfig.json:38-45) workers/ 는 타입 검사 밖 — 그래서 로직은 전부 src/server/cron/v2CronSchedule.ts 에 두고 workers/cron-trigger/index.ts 는 그 함수를 부르는 몇 줄만 둔다"
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/cron && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR90-CRONWORKER — v2 예약 작업을 Cloudflare Worker 가 부른다

## 확정 사실 (원문 A:/lanes/_drafts/PGR90-DEPLOY/FACTS.md)

- v2 예약 라우트 6개는 POST 만 내보내고 `x-cron-secret` 헤더로 인증한다(src/server/cron/requireCronSecret.ts:9-25). `vercel.json` 의 크론 10개는 전부 옛 `/api/cron/*` 이라 v2 는 지금 아무도 부르지 않는다.
- Vercel 은 무료(Hobby) 요금제다(금고: Pro 전환은 판매 직전). Hobby 크론은 하루 1번만 돈다 — 옛 minutely-dispatcher 가 `0 0 * * *` 인 이유.
- 주기 요구: payment-reconcile 은 `RECONCILE_MIN_AGE_MINUTES = 10`(src/server/billing/payments/schemas.ts:16) → 10분마다. realtime-dispatch 는 신호 전달이라 1분마다. fx-collect 는 수출입은행 환율이 평일 오전 11시 무렵 올라오므로 KST 11:30. subscription-renewal·token-lot-expiry·module-backfill 은 하루 1번.
- Cloudflare 예약 실행(Cron Triggers)은 UTC 기준이다. KST 11:30 = UTC 02:30.

## 할 일

### §0 실패하는 시험 먼저 — `src/server/cron/v2CronSchedule.test.ts`

`fetchImpl` 은 `vi.fn()` 으로 만든 가짜를 인자로 넘긴다(전역 fetch 를 건드리지 않는다).

| 시험 이름 | 입력 | 기대 |
|---|---|---|
| C1 `'일정 표의 경로 6개가 실제 v2 예약 라우트와 같다'` | `Object.values(V2_CRON_SCHEDULE).flat()` | 정렬하면 `['/api/v2/cron/fx-collect','/api/v2/cron/module-backfill','/api/v2/cron/payment-reconcile','/api/v2/cron/realtime-dispatch','/api/v2/cron/subscription-renewal','/api/v2/cron/token-lot-expiry']` 와 같고 중복 없음. 각 경로마다 `fs.existsSync(path.join(process.cwd(), 'src/app', p, 'route.ts'))` 가 true |
| C2 `'wrangler.toml 의 crons 가 일정 표 키와 같다'` | `workers/cron-trigger/wrangler.toml` 원문 | `/crons\s*=\s*\[([^\]]*)\]/` 로 뽑은 따옴표 문자열 목록을 정렬한 것이 `Object.keys(V2_CRON_SCHEDULE).sort()` 와 같다 |
| C3 `'각 경로를 POST 와 x-cron-secret 으로 부른다'` | `runV2Cron('*/10 * * * *', 'https://example.test', 's3cret', fetchMock)`, fetchMock 은 `new Response('{}', { status: 200 })` | fetchMock 1번 호출, 첫 인자 `'https://example.test/api/v2/cron/payment-reconcile'`, 둘째 인자 `method: 'POST'`, `headers['x-cron-secret'] === 's3cret'`. 반환 `[{ path: '/api/v2/cron/payment-reconcile', status: 200 }]` |
| C4 `'하나가 실패해도 나머지를 부르고 마지막에 던진다'` | `runV2Cron('30 2 * * *', ...)`, 첫 호출만 status 500, 나머지 200 | fetchMock 4번 호출(그 cron 식의 경로 수). `rejects.toThrow` 이고 메시지에 실패한 경로와 `500` 이 들어 있고 `'s3cret'` 은 없다 |
| C5 `'fetch 가 던져도 나머지를 부른다'` | 첫 호출만 `mockRejectedValueOnce(new Error('net'))` | fetchMock 4번 호출, rejects. 메시지에 `'s3cret'` 없음 |
| C6 `'모르는 cron 식이면 던지고 아무것도 부르지 않는다'` | `'0 0 * * *'` | rejects, fetchMock 0번 |
| C7 `'BASE_URL 이 https 가 아니거나 비밀이 비면 던진다'` | baseUrl `'http://example.test'` / `''`, secret `''` 각각 | 셋 다 rejects, fetchMock 0번 |
| C8 `'BASE_URL 끝의 / 를 한 번만 붙인다'` | baseUrl `'https://example.test/'` | 첫 인자 `'https://example.test/api/v2/cron/payment-reconcile'` |

§1 전에 돌려 실패를 보고서에 적는다.

### §1 `src/server/cron/v2CronSchedule.ts` (새 파일)

- **import 는 하나도 두지 마라**(`@/` 별칭·`node:` 모듈 금지) — Worker 가 상대 경로로 이 파일을 그대로 묶기 때문이다.
- `export const V2_CRON_SCHEDULE: Readonly<Record<string, readonly string[]>>` 를 정확히 이 값으로:
  - `'* * * * *'`: `['/api/v2/cron/realtime-dispatch']`
  - `'*/10 * * * *'`: `['/api/v2/cron/payment-reconcile']`
  - `'30 2 * * *'`(KST 11:30): `['/api/v2/cron/fx-collect', '/api/v2/cron/subscription-renewal', '/api/v2/cron/token-lot-expiry', '/api/v2/cron/module-backfill']`
  - 각 키 위에 한 줄 주석으로 KST 시각·이유.
- `export async function runV2Cron(cron: string, baseUrl: string, secret: string, fetchImpl: (url: string, init: { method: string; headers: Record<string, string> }) => Promise<{ status: number }>): Promise<Array<{ path: string; status: number }>>`:
  1. `secret === ''` 이거나 `!baseUrl.startsWith('https://')` 이면 `throw new Error('예약 실행 설정이 없습니다')`.
  2. 표에 없는 cron 이면 `throw new Error('알 수 없는 예약 식: ' + cron)`.
  3. 기준 주소 끝의 `/` 하나를 떼고, 경로를 **차례로**(동시 아님) `fetchImpl(base + path, { method: 'POST', headers: { 'x-cron-secret': secret } })` 로 부른다. 던지면 그 경로를 status 0 으로 기록하고 계속한다.
  4. 2xx 가 아닌 결과가 하나라도 있으면 모두 부른 뒤 `throw new Error('예약 실행 실패: ' + <path=status 를 쉼표로 이은 것>)`. 메시지에 secret·응답 본문을 넣지 마라.
  5. 모두 2xx 면 결과 배열을 돌려준다.

### §2 `workers/cron-trigger/index.ts` (새 파일)

- `import { runV2Cron } from '../../src/server/cron/v2CronSchedule';`
- 최소 타입을 파일 안에 직접 둔다(`@cloudflare/workers-types` 설치 금지): `interface Env { BASE_URL?: string; CRON_SECRET?: string }`, `interface ScheduledController { cron: string }`, `interface ExecutionContext { waitUntil(p: Promise<unknown>): void }`.
- `export default { async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> { ctx.waitUntil(runV2Cron(controller.cron, env.BASE_URL ?? '', env.CRON_SECRET ?? '', (u, i) => fetch(u, i))); } };`
- 그 밖의 핸들러(fetch 등)는 만들지 마라 — 밖에서 이 Worker 를 불러 예약 작업을 돌릴 수 없어야 한다.

### §3 `workers/cron-trigger/wrangler.toml` (새 파일)

```toml
name = "cobil-one-cron"
main = "index.ts"
compatibility_date = "2026-11-01"

[triggers]
crons = ["* * * * *", "*/10 * * * *", "30 2 * * *"]
```
- `BASE_URL`·`CRON_SECRET` 은 이 파일에 적지 마라(배포 때 `wrangler secret put` 으로 넣는다 — 이 계약 밖). 파일 맨 위에 주석 한 줄: `# BASE_URL·CRON_SECRET 은 wrangler secret put 으로 등록한다. 값은 이 파일에 쓰지 않는다.`

### §4 보고서·커밋

`REPORT_PGR90-CRONWORKER.md`: §0 실패, 시험 이름별 결과, verify 꼬리 20줄, 줄 수, 배포 때 할 일 표(① Cloudflare 계정에서 `wrangler deploy`(workers/cron-trigger) ② `wrangler secret put CRON_SECRET`(운영 Vercel 의 CRON_SECRET 과 같은 값) ③ `wrangler secret put BASE_URL`(운영 주소) ④ 운영 Vercel 에 CRON_SECRET·v2 DB 환경변수 존재 확인 ⑤ Cloudflare 무료 요금제의 예약 식 개수 한도가 3개 이상인지 확인 — 전부 사장님 승인 뒤 안티 배포 계약에서). 커밋 1개: `feat(cron): PGR90 v2 예약 작업 Cloudflare Worker 실행기`.

## 허용

- 새 시험 파일 안의 `fs`·`path` import 와 도우미 함수.

## 금지

- v2 예약 라우트 6개(src/app/api/v2/cron/*/route.ts)와 requireCronSecret.ts:9-25 를 고치지 마라 — GET·Bearer 를 더하지 마라.
- `vercel.json` 을 고치지 마라. 옛 minutely-dispatcher(src/app/api/cron/minutely-dispatcher/route.ts)에 v2 를 끼우지 마라.
- `npm install`·`package.json` 수정 금지(wrangler·workers-types 설치 금지 — 레인의 node_modules 는 공유 정션이다).
- 비밀 값·운영 주소를 어떤 파일에도 쓰지 마라. 오류 메시지에 secret 을 넣지 마라.
- `wrangler deploy`·`wrangler secret` 을 실행하지 마라.
- 린트 경고를 늘리지 마라(현재 220 = 상한 220).
- 하네스·시험은 포그라운드로만 돌린다.
