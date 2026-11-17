# REPORT_PGR90-CRONWORKER

## 1. §0 실패 내역 (TDD 사전 검증)

구현체 생성 전 `src/server/cron/v2CronSchedule.test.ts`를 먼저 작성하고 `npx vitest run src/server/cron`을 실행하여 의도된 실패(Red)를 확인하였습니다.

```
 RUN  v4.1.12 A:/lanes/pgr90-cronworker

 ❯ src/server/cron/v2CronSchedule.test.ts (0 test)

⎯⎯⎯⎯⎯⎯ Failed Suites 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/cron/v2CronSchedule.test.ts [ src/server/cron/v2CronSchedule.test.ts ]
Error: Cannot find module './v2CronSchedule' imported from A:/lanes/pgr90-cronworker/src/server/cron/v2CronSchedule.test.ts
 ❯ src/server/cron/v2CronSchedule.test.ts:4:1
      2| import fs from 'node:fs';
      3| import path from 'node:path';
      4| import { V2_CRON_SCHEDULE, runV2Cron } from './v2CronSchedule';
```

## 2. 시험 이름별 결과

총 8개 테스트 전체 통과 (Green):

| 시험 번호 | 시험 이름 | 결과 |
|---|---|---|
| C1 | `일정 표의 경로 6개가 실제 v2 예약 라우트와 같다` | PASS |
| C2 | `wrangler.toml 의 crons 가 일정 표 키와 같다` | PASS |
| C3 | `각 경로를 POST 와 x-cron-secret 으로 부른다` | PASS |
| C4 | `하나가 실패해도 나머지를 부르고 마지막에 던진다` | PASS |
| C5 | `fetch 가 던져도 나머지를 부른다` | PASS |
| C6 | `모르는 cron 식이면 던지고 아무것도 부르지 않는다` | PASS |
| C7 | `BASE_URL 이 https 가 아니거나 비밀이 비면 던진다` | PASS |
| C8 | `BASE_URL 끝의 / 를 한 번만 붙인다` | PASS |

## 3. verify 꼬리 20줄

검증 명령어: `cmd /c "npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/cron && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint"`

```
> my-db@1.0.0 typecheck:strict
> tsc --noEmit -p tsconfig.strict.json


 RUN  v4.1.12 A:/lanes/pgr90-cronworker


 Test Files  1 passed (1)
      Tests  8 passed (8)
   Start at  06:18:50
   Duration  324ms (transform 27ms, setup 0ms, import 46ms, tests 35ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Firebase Ratchet] PASS: Firebase import 파일 수 833개 (기준선: 902개)
[Firebase Ratchet] INFO: 기준선을 낮출 수 있습니다: 현재 833 < 기준선 902

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=220 max=220
```

## 4. 파일별 줄 수 (200줄 가드 준수)

- `src/server/cron/v2CronSchedule.ts`: 57줄
- `src/server/cron/v2CronSchedule.test.ts`: 116줄
- `workers/cron-trigger/index.ts`: 20줄
- `workers/cron-trigger/wrangler.toml`: 7줄
- `REPORT_PGR90-CRONWORKER.md`: 88줄

## 5. 배포 시 할 일 (사장님 승인 후 배포 계약에서 실행)

| 단계 | 항목 | 작업 내용 |
|---|---|---|
| ① | `wrangler deploy` | Cloudflare 계정에서 `workers/cron-trigger` 디렉터리 배포 실행 |
| ② | `wrangler secret put CRON_SECRET` | 운영 Vercel의 `CRON_SECRET`과 일치하는 시크릿 등록 |
| ③ | `wrangler secret put BASE_URL` | 운영 Next.js 호스트 주소(`https://...`) 등록 |
| ④ | 환경변수 검증 | 운영 Vercel에 `CRON_SECRET` 및 v2 DB 환경변수 정상 등록 여부 확인 |
| ⑤ | 요금제 한도 확인 | Cloudflare 무료 요금제의 예약 식 개수 한도(최대 3개 이상 지원) 확인 |
