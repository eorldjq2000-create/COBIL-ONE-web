---
intent: E2E-C1 — 로컬판 v1.0 완료 기준 1번(전 화면 크롤 410·403·409·5xx·빨간 토스트·SaaS 문구·외부 요청 0건)을 잴 도구가 없다(11-26 감사: 기존 e2e 는 전체 모듈 부여 트리거가 켜진 시험 DB 에서 돌고 응답을 단언하지 않음). 실제 설치본과 같은 경로(launcher applyMigrations·로컬 계정·라이선스 활성화)로 회사를 만든 뒤 모든 화면을 돌며 결함을 수집하는 크롤을 만든다. 수집 모드(기본, 결함이 있어도 통과)와 단언 모드(CRAWL_ASSERT=1, 0건 기대) 둘 다.
risk: medium
manual: contract-v1
owns:
  - tests/e2e/crawl/crawlLib.mjs
  - tests/e2e/crawl/crawl-lib.test.mjs
  - tests/e2e/crawl/egressLog.mjs
  - tests/e2e/crawl/run-crawl.mjs
  - tests/e2e/crawl/crawl.spec.ts
  - playwright.crawl.config.ts
  - playwright.config.ts
  - package.json
  - PLAN.md
  - REPORT_E2E-C1.md
owns_source: git ls-files playwright.config.ts package.json
impact_source: grep -rl --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude-dir=_prod_batches -e testIgnore -e test:crawl .
tests_checked: grep -rl --exclude-dir=node_modules -e package.json -e playwright.config tests scripts ops src
verify: node --test tests/e2e/crawl/crawl-lib.test.mjs && npx eslint tests/e2e/crawl/crawlLib.mjs tests/e2e/crawl/crawl-lib.test.mjs tests/e2e/crawl/egressLog.mjs tests/e2e/crawl/run-crawl.mjs tests/e2e/crawl/crawl.spec.ts playwright.crawl.config.ts playwright.config.ts --max-warnings 0 && npx playwright test --config playwright.crawl.config.ts --list
attempt: 1
open:
  - none
---

# E2E-C1 — 로컬판 전 화면 크롤(수집 모드·단언 모드)

이 계약은 시험 도구만 만든다. 앱 코드(`src/**`)·마이그레이션·설치기는 한 줄도 고치지 않는다.
모든 새 파일은 BOM 없이 UTF-8, 각 파일 199줄 이하. 한글은 파일 편집 도구로 쓴다(셸 echo 금지).
`crawlLib.mjs`·`egressLog.mjs` 에 최상위 await 금지(스펙 .ts 가 require 로 불러온다).

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — 새 파일 tests/e2e/crawl/crawl-lib.test.mjs
아래 글자 그대로 새 파일을 만든다(시험 12개). 이름·단언을 바꾸지 않는다.
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  listPageRoutes, isExcludedRoute, listMenuHrefs, buildCrawlTargets, isAllowedHost,
  isBlockedStatus, findSaasPhrases, summarize, renderReport, startFakeLicenseServer,
} from './crawlLib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'crawl-lib-'));
const touch = (file, text = '') => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test('listPageRoutes: 그룹 폴더는 지우고 [[...]] 는 바닥 경로로, [id] 는 뺀다', () => {
  const dir = tmp();
  for (const p of ['page.tsx', '(dashboard)/dashboard/page.tsx', 'orders/[id]/page.tsx', 'production/[[...slug]]/page.tsx', 'settings/billing/page.tsx', 'settings/billing/Panel.tsx']) {
    touch(path.join(dir, p));
  }
  assert.deepEqual(listPageRoutes(dir), ['/', '/dashboard', '/production', '/settings/billing']);
});

test('isExcludedRoute: 공개·인증·포털 화면과 루트는 뺀다', () => {
  assert.equal(isExcludedRoute('/'), true);
  assert.equal(isExcludedRoute('/register-staff'), true);
  assert.equal(isExcludedRoute('/portal/orders'), true);
  assert.equal(isExcludedRoute('/login?next=1'), true);
  assert.equal(isExcludedRoute('/registerx'), false);
  assert.equal(isExcludedRoute('/dashboard'), false);
});

test('listMenuHrefs: 시험 파일과 외부 주소는 빼고 정렬한다', () => {
  const dir = tmp();
  touch(path.join(dir, 'business.ts'), `{ href: "/finance" }, { href: '/collaboration?tab=tasks' }, { href: "https://x.test" }`);
  touch(path.join(dir, 'business.test.ts'), `{ href: "/nope" }`);
  assert.deepEqual(listMenuHrefs(dir), ['/collaboration?tab=tasks', '/finance']);
});

test('buildCrawlTargets: 합치고 제외 규칙을 적용해 정렬한다', () => {
  assert.deepEqual(
    buildCrawlTargets({ pageRoutes: ['/', '/dashboard', '/login', '/finance'], menuHrefs: ['/finance', '/collaboration?tab=tasks', '/portal/orders'] }),
    ['/collaboration?tab=tasks', '/dashboard', '/finance'],
  );
});

test('isAllowedHost: 루프백·data·blob·라이선스 서버만 허용', () => {
  const lic = 'https://license.cobil.kr';
  assert.equal(isAllowedHost('http://127.0.0.1:3210/x', lic), true);
  assert.equal(isAllowedHost('http://localhost/x', lic), true);
  assert.equal(isAllowedHost('data:image/png;base64,AA', lic), true);
  assert.equal(isAllowedHost('blob:http://127.0.0.1/abc', lic), true);
  assert.equal(isAllowedHost('https://license.cobil.kr/api/v1/notices', lic), true);
  assert.equal(isAllowedHost('https://fonts.googleapis.com/css', lic), false);
  assert.equal(isAllowedHost('https://api.open-meteo.com/v1', undefined), false);
});

test('isBlockedStatus: 403·409·410·5xx 와 API 404 만 잡는다', () => {
  for (const s of [403, 409, 410, 500, 503]) assert.equal(isBlockedStatus(s, 'http://h/api/v2/x'), true, String(s));
  assert.equal(isBlockedStatus(404, 'http://h/api/v2/x'), true);
  assert.equal(isBlockedStatus(404, 'http://h/ko/x'), false);
  assert.equal(isBlockedStatus(401, 'http://h/api/v2/x'), false);
  assert.equal(isBlockedStatus(200, 'http://h/api/v2/x'), false);
});

test('findSaasPhrases: 목록 순서대로 들어 있는 문구만', () => {
  assert.deepEqual(findSaasPhrases('요금제를 확인하고 구독을 연장하세요'), ['구독', '요금제']);
  assert.deepEqual(findSaasPhrases('재고 현황'), []);
});

const sample = () => ({
  startedAt: '2026-11-26T00:00:00.000Z', mode: 'collect', targets: ['/finance'], menuHrefs: ['/finance', '/hr'],
  sidebar: [{ href: '/finance', text: '재무' }],
  screens: [{ target: '/finance', finalPath: '/ko/finance', status: 200, mainTextLength: 5, errorToastCount: 1, blockedCount: 1 }],
  blockedResponses: [{ screen: '/finance', method: 'GET', path: '/api/finance/x', status: 410, code: 'GONE' }],
  errorToasts: [{ screen: '/finance', text: 'a|b' }], saasHits: [], externalRequests: [], serverEgress: [], pageErrors: [],
  licenseCalls: [], seed: { grantAllTrigger: 0, modules: [] },
});

test('summarize: 항목별 건수', () => {
  assert.deepEqual(summarize(sample()), { blockedResponses: 1, errorToasts: 1, saasHits: 0, externalRequests: 0, serverEgress: 0, pageErrors: 0 });
});

test('renderReport: 요약표·차단 행·없음 표시·| 이스케이프·안 보인 메뉴', () => {
  const md = renderReport(sample());
  assert.ok(md.startsWith('# 전 화면 크롤 결과'));
  assert.ok(md.includes('| 차단 응답(403·409·410·5xx·API 404) | 1 |'));
  assert.ok(md.includes('| /finance | GET | /api/finance/x | 410 | GONE |'));
  assert.ok(md.includes('a\\|b'));
  assert.ok(md.includes('## SaaS 잔재\n\n- 없음'));
  assert.ok(md.includes('## 사이드바에 안 보인 메뉴\n\n- /hr'));
  assert.ok(md.includes('| /finance | /ko/finance | 200 | 5 | 예 | 1 |'));
});

test('startFakeLicenseServer: 활성화 200, 검증 401, 그 밖 404, 호출 기록', async () => {
  const logFile = path.join(tmp(), 'calls.jsonl');
  const srv = await startFakeLicenseServer({ logFile });
  try {
    const post = (p) => fetch(srv.url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const a = await post('/api/v1/license/activate');
    assert.equal(a.status, 200);
    assert.equal((await a.json()).ok, true);
    const v = await post('/api/v1/auth/verify');
    assert.equal(v.status, 401);
    assert.equal((await v.json()).error.code, 'INVALID_TOKEN');
    assert.equal((await fetch(srv.url + '/x')).status, 404);
    const lines = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((l) => `${l.method} ${l.path}`), ['POST /api/v1/license/activate', 'POST /api/v1/auth/verify', 'GET /x']);
  } finally {
    await srv.close();
  }
});

test('egressLog: 외부 호출은 호스트·경로만 남기고 루프백·쿼리는 남기지 않는다', () => {
  const logFile = path.join(tmp(), 'egress.jsonl');
  const script = "await fetch('http://example.invalid/a?secret=1').catch(() => {}); await fetch('http://127.0.0.1:9/b').catch(() => {}); const http = await import('node:http'); const r = http.request('http://example.invalid/c'); r.on('error', () => {}); r.end();";
  const res = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(here, 'egressLog.mjs')).href, '--input-type=module', '-e', script], { env: { ...process.env, CRAWL_EGRESS_LOG: logFile }, encoding: 'utf8', timeout: 30000 });
  assert.equal(res.status, 0, res.stderr);
  const raw = fs.readFileSync(logFile, 'utf8');
  assert.ok(!raw.includes('secret'));
  assert.ok(!raw.includes('127.0.0.1'));
  const lines = raw.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => `${l.kind} ${l.host} ${l.path}`), ['fetch example.invalid /a', 'http example.invalid /c']);
});

test('playwright.config.ts 가 크롤 폴더를 일반 e2e 에서 뺀다', () => {
  const text = fs.readFileSync(path.join(here, '..', '..', '..', 'playwright.config.ts'), 'utf8');
  assert.ok(text.includes("testIgnore: ['**/known-defects/**', '**/crawl/**'],"));
});
```

### 2. 새 파일 tests/e2e/crawl/crawlLib.mjs — 순수 함수 + 가짜 라이선스 서버
`node:fs`·`node:path`·`node:http` 만 import. 아래 이름으로 export(시험 1번이 import 하는 10개 + 상수 2개).

- `export const EXCLUDED_PREFIXES = ['/login', '/register', '/register-staff', '/join-company', '/forgot-password', '/verify-email', '/mfa-recovery', '/auth', '/apply', '/terms', '/privacy', '/refund', '/unauthorized', '/forbidden', '/pending-approval', '/maintenance-preview', '/portal'];`
- `export const SAAS_PHRASES = ['구독', '요금제', '플랜 업그레이드', '업그레이드', '무료 체험', '결제 수단', '토큰 구매', 'Firebase', 'SaaS'];`
- `listPageRoutes(appDir)`: appDir 아래를 재귀로 돌며 파일 이름이 정확히 `page.tsx` 인 것만 모은다. 폴더 조각마다: `(`로 시작하고 `)`로 끝나면 버린다 / `[[...`로 시작하면 그 조각과 그 뒤를 버리고 거기서 경로를 끝낸다 / 그 밖에 `[`로 시작하면 이 화면 전체를 뺀다. 조각이 없으면 `'/'`, 있으면 `'/' + 조각.join('/')`. 중복 없이 문자열 정렬(`sort()`)해 돌려준다.
- `isExcludedRoute(route)`: `?` 앞 경로 p 만 본다. `p === '/'` 이면 true. EXCLUDED_PREFIXES 의 x 중 `p === x || p.startsWith(x + '/')` 가 하나라도 있으면 true, 아니면 false.
- `listMenuHrefs(dataDir)`: dataDir 바로 아래(재귀 아님) `.ts` 파일 중 `.test.ts` 로 끝나지 않는 것만 읽어 정규식 `/href:\s*["'\`]([^"'\`]+)["'\`]/g` 로 값을 모은다. `/` 로 시작하는 값만 남기고 중복 없이 `sort()`.
- `buildCrawlTargets({ pageRoutes, menuHrefs })`: 두 배열을 합쳐 `isExcludedRoute` 가 true 인 것을 빼고 중복 없이 `sort()`.
- `isAllowedHost(urlString, licenseServerUrl)`: `data:`·`blob:`·`about:` 로 시작하면 true. 그 밖은 `new URL(urlString).hostname` 이 `127.0.0.1`·`localhost`·`[::1]`·`::1` 중 하나면 true. licenseServerUrl 이 있고 hostname 이 `new URL(licenseServerUrl).hostname` 과 같으면 true. 나머지 false. URL 파싱 실패면 false.
- `isBlockedStatus(status, url)`: 403·409·410 이거나 500 이상이면 true. 404 이고 `new URL(url).pathname` 이 `/api/` 로 시작하면 true. 그 밖 false.
- `findSaasPhrases(text)`: SAAS_PHRASES 순서대로 `text.includes(p)` 인 것만 배열로.
- `summarize(result)`: `{ blockedResponses, errorToasts, saasHits, externalRequests, serverEgress, pageErrors }` 각 배열의 length.
- `renderReport(result)`: 줄을 `\n` 으로 이은 마크다운. 칸 글자는 `String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ')` 로 이스케이프. 절은 `## 제목` 줄, 빈 줄, 그 다음 표(머리 줄 + `|---|…|` 줄 + 행) 또는 행이 없으면 `- 없음`. 절 사이는 빈 줄 하나. 순서와 칸:

  | 순서 | 줄·절 | 칸(표 머리) / 내용 |
  |---|---|---|
  | 1 | `# 전 화면 크롤 결과` | 첫 줄 |
  | 2 | `- 실행: {startedAt} · 대상 {targets.length}개 · 모드 {mode}` | 빈 줄 뒤 |
  | 3 | `## 요약` | `항목`·`건수` — 행 이름 6개 순서대로: `차단 응답(403·409·410·5xx·API 404)`, `빨간 토스트`, `SaaS 잔재 화면`, `외부 요청(브라우저)`, `외부 요청(서버)`, `페이지 오류` (값은 summarize) |
  | 4 | `## 차단 응답` | `화면`·`메서드`·`경로`·`상태`·`코드` (code 가 null 이면 `-`) |
  | 5 | `## 빨간 토스트` | `화면`·`문구` |
  | 6 | `## SaaS 잔재` | `화면`·`문구`·`결제 링크 수` (문구는 phrases.join(', ')) |
  | 7 | `## 외부 요청(브라우저)` | `화면`·`호스트`·`경로`·`종류` |
  | 8 | `## 외부 요청(서버)` | `호스트`·`경로`·`횟수` |
  | 9 | `## 페이지 오류` | `화면`·`메시지` |
  | 10 | `## 화면별` | `대상`·`최종 경로`·`응답`·`본문 글자 수`·`빈 화면 후보`·`차단 응답 수` (status null 이면 `-`, 빈 화면 후보는 mainTextLength < 20 이면 `예` 아니면 `아니오`) |
  | 11 | `## 사이드바 항목` | `경로`·`이름` |
  | 12 | `## 사이드바에 안 보인 메뉴` | 표가 아니라 menuHrefs 중 sidebar 의 href 에 없는 것을 한 줄씩 `- {href}`, 없으면 `- 없음` |
  | 13 | `## 라이선스 서버 호출` | `메서드`·`경로` |
  | 14 | `## 시드 상태` | 빈 줄, json 코드 펜스 여는 줄, `JSON.stringify(seed, null, 2)`, 코드 펜스 닫는 줄 |

  표의 한 행은 `| a | b | c |` 모양(칸 앞뒤 공백 하나).
- `startFakeLicenseServer({ logFile, port = 0 })`: `http.createServer` 로 127.0.0.1 에 listen 하고 `Promise<{ url, close }>` 를 돌려준다(url 은 `http://127.0.0.1:{실제 포트}`, close 는 서버를 닫는 Promise). 요청마다 본문을 끝까지 읽은 뒤 logFile 에 `JSON.stringify({ method, path: pathname, at: ISO 시각 })` 한 줄을 `fs.appendFileSync` 로 붙이고 응답(content-type application/json):

  | 요청 | 상태 | 본문 |
  |---|---|---|
  | POST /api/v1/license/activate | 200 | `{"ok":true,"data":{"activated":true}}` |
  | POST /api/v1/auth/verify | 401 | `{"ok":false,"error":{"code":"INVALID_TOKEN"}}` |
  | 그 밖 | 404 | `{"ok":false,"error":{"code":"NOT_FOUND"}}` |

### 3. 새 파일 tests/e2e/crawl/egressLog.mjs — 서버 외부 호출 기록(차단 아님)
`node --import` 로 서버보다 먼저 실렸을 때만 동작한다. env `CRAWL_EGRESS_LOG` 가 없으면 아무것도 하지 않는다.
- `record(kind, target)`: target 을 URL 로 바꾼다(문자열·URL 이면 그대로, 객체면 `${protocol || 'http:'}//${hostname || host}${path || '/'}`). hostname 이 `127.0.0.1`·`localhost`·`::1`·`[::1]` 이면 기록 안 함. 아니면 `fs.appendFileSync(CRAWL_EGRESS_LOG, JSON.stringify({ kind, host: hostname, path: pathname, at }) + '\n')`. 쿼리·본문·헤더는 남기지 않는다. 내부 예외는 모두 삼킨다(원래 호출을 절대 막지 않는다).
- `globalThis.fetch` 를 감싼다: 첫 인자(문자열·URL·Request 면 `.url`)로 `record('fetch', …)` 후 원래 fetch 를 같은 인자로 호출해 그 결과를 그대로 돌려준다.
- `http.request`·`http.get` 을 감싸 `record('http', 첫 인자)`, `https.request`·`https.get` 을 감싸 `record('https', 첫 인자)` 후 원래 함수를 같은 인자로 호출해 돌려준다.

### 4. 새 파일 tests/e2e/crawl/run-crawl.mjs — 실행기(리눅스 노트북용)
저장소 루트에서 `node tests/e2e/crawl/run-crawl.mjs` 로 돈다. 입력 env: `CRAWL_OUT_DIR`(없으면 `os.tmpdir()/cobil-crawl/<ISO 시각, : 를 - 로>`), `CRAWL_PG_BIN`(기본 `/usr/lib/postgresql/17/bin`), `CRAWL_PG_PORT`(기본 55432), `CRAWL_APP_PORT`(기본 3210), `CRAWL_SKIP_BUILD`(`1` 이면 빌드 생략, 단 `.next/standalone/server.js` 가 없으면 오류), `CRAWL_ASSERT`·`CRAWL_LIMIT` 은 스펙에 그대로 넘김. 순서:
1. OUT 폴더 생성, `tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-crawl-pg-'))`, dataDir = tmp/data.
2. `spawnSync(path.join(PG_BIN, 'initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C.UTF-8'])`, 이어 `path.join(PG_BIN, 'pg_ctl')` 로 `['-D', dataDir, '-l', path.join(tmp, 'pg.log'), '-w', '-o', '-p <PG_PORT> -c listen_addresses=127.0.0.1 -k <tmp>', 'start']`. 실패(status≠0)면 오류.
3. `pg` Client(postgres 사용자, 127.0.0.1:PG_PORT, db postgres)로 `CREATE DATABASE cobil_one ENCODING 'UTF8'`.
4. `import { applyMigrations } from '../../../ops/local-installer/launcher.mjs'` 로 `applyMigrations({ databaseUrl: <postgres 사용자, cobil_one>, migrationsDir: path.resolve('db/migrations') })` — 실제 설치본과 같은 경로. `scripts/db/migrate.mjs` 는 쓰지 않는다.
5. `appPass = crypto.randomBytes(24).toString('hex')`, 관리 Client(cobil_one)로 `ALTER ROLE cobil_app WITH LOGIN PASSWORD ` + `client.escapeLiteral(appPass)`. `SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'test_grant_all_modules'` 값을 `seed.grantAllTrigger` 로.
6. `startFakeLicenseServer({ logFile: OUT/license-calls.jsonl })`.
7. 빌드(생략 아니면): `npm run build` 를 env `COBIL_LOCAL_BUILD=true`, `NEXT_PUBLIC_COBIL_LOCAL_MODE=true`, `NODE_OPTIONS=--max-old-space-size=3584` 로 stdio inherit. 성공 뒤 `fs.cpSync('.next/static', '.next/standalone/.next/static', { recursive: true })`, `fs.cpSync('public', '.next/standalone/public', { recursive: true })`.
8. 서버 env = process.env 복사 후 `COBIL_TEST_GRANT_ALL_MODULES`·`SUPABASE_URL`·`NEXT_PUBLIC_SUPABASE_URL`·`SUPABASE_ANON_KEY`·`NEXT_PUBLIC_SUPABASE_ANON_KEY` 삭제, 그리고 `PORT`=APP_PORT, `HOSTNAME`=`127.0.0.1`, `COBIL_LOCAL_MODE`·`NEXT_PUBLIC_COBIL_LOCAL_MODE`·`COBIL_LOCAL_BUILD`=`true`, `DATABASE_URL`·`PG_APP_URL`= cobil_app 사용자·appPass·127.0.0.1:PG_PORT·cobil_one 으로 만든 접속 문자열(`encodeURIComponent` 사용), `LOCAL_SESSION_SECRET`·`VAT_ENCRYPTION_SECRET`·`CARRIER_ENCRYPTION_SECRET`=각각 `crypto.randomBytes(32).toString('hex')`, `LICENSE_SERVER_URL`=가짜 서버 url, `COBIL_BASE_DIR`=tmp, `CRAWL_EGRESS_LOG`=OUT/server-egress.jsonl, `NODE_OPTIONS`=`--import ` + `pathToFileURL(egressLog.mjs 절대경로).href`. `spawn(process.execPath, ['.next/standalone/server.js'], { env, stdio: ['ignore', 로그, 로그] })`, 로그는 OUT/server.log 파일 스트림(열린 뒤에 spawn).
9. `http://127.0.0.1:APP_PORT/ko/login` 이 500 미만으로 응답할 때까지 최대 180초 기다린다(1초 간격).
10. 회원가입: POST `/api/v2/local-auth` 본문 `{ action: 'signup', email: 'crawl-owner@cobil.test', password, display_name: '크롤 관리자' }`(password = `crypto.randomBytes(12).toString('hex') + 'Aa1!'`). 200 이 아니면 상태와 본문 앞 300자로 오류. `json.session.access_token` 을 쓴다.
11. 회사 등록: POST `/api/v2/onboarding/company`, 헤더 `authorization: Bearer <토큰>`, `content-type: application/json`, `idempotency-key: crypto.randomUUID()`, 본문 `{ company_name: '크롤시험 주식회사', display_name: '크롤 관리자', agree_terms: true, agree_privacy: true, agree_dpa: true, agree_marketing: false, license_code: 'CRWL-0000-0000-0001' }`. 201 이 아니면 상태와 본문 앞 300자로 오류. `seed.companyId = json.company_id`.
12. `seed.modules = (await admin.query('SELECT * FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id', [companyId])).rows`. seed 를 OUT/seed.json 에 쓴다.
13. `spawnSync(npx, ['playwright', 'test', '--config', 'playwright.crawl.config.ts'], { stdio: 'inherit', env: { ...process.env, E2E_BASE_URL, CRAWL_EMAIL, CRAWL_PASSWORD, CRAWL_OUT_DIR: OUT, CRAWL_SEED_JSON, CRAWL_EGRESS_LOG, CRAWL_LICENSE_LOG, LICENSE_SERVER_URL: 가짜 url } })` (npx 는 `process.platform === 'win32' ? 'npx.cmd' : 'npx'`). 종료 코드를 기억한다.
14. finally: 서버 kill(SIGTERM), 가짜 서버 close, 관리 Client end, `pg_ctl -D dataDir -m fast stop`, `fs.rmSync(tmp, { recursive: true, force: true })`. 마지막에 `CRAWL_OUT_DIR=<OUT>` 한 줄과 OUT/crawl-report.md 가 있으면 그 내용을 stdout 에 찍고 `process.exit(종료 코드 ?? 1)`. 오류면 메시지와 OUT/server.log 마지막 40줄을 stderr 에 찍고 exit 1. 비밀번호·비밀값·접속 문자열은 어디에도 찍지 않는다.

### 5. 새 파일 tests/e2e/crawl/crawl.spec.ts — Playwright 스펙(시험 1개)
`import { test, expect } from '@playwright/test';` + node:fs·node:path + `./crawlLib.mjs` 의 함수들. `test.use({ trace: 'off', screenshot: 'off', video: 'off' })` 는 파일 최상위에. 시험 이름 `'로컬판 전 화면 크롤'`, `test.setTimeout(3 * 60 * 60 * 1000)`.
1. `result` = `{ startedAt, mode: CRAWL_ASSERT === '1' ? 'assert' : 'collect', targets: [], menuHrefs: [], sidebar: [], screens: [], blockedResponses: [], errorToasts: [], saasHits: [], externalRequests: [], serverEgress: [], pageErrors: [], licenseCalls: [], seed: null }`, `let current = '(login)'`.
2. 듣기: `page.on('response')` — `isBlockedStatus(status, url)` 면 본문 JSON 을 시도해 `code = json?.error?.code ?? json?.code ?? null`(실패면 null), `{ screen: current, method, path: pathname, status, code }` push. `page.on('request')` — `!isAllowedHost(url, process.env.LICENSE_SERVER_URL)` 면 `{ screen: current, host, path: pathname, type: resourceType() }` push. `page.on('pageerror')` — `{ screen: current, message: 앞 300자 }` push.
3. 로그인: `/ko/login` → `#login-email`·`#login-password` 에 CRAWL_EMAIL·CRAWL_PASSWORD → `getByRole('button', { name: '로그인', exact: true })` 클릭 → `page.waitForURL(/\/ko\/dashboard/, { timeout: 60000 })`. 실패면 `throw new Error('로그인 실패: ' + page.url())`(두 모드 모두 실패).
4. 대상: `result.menuHrefs = listMenuHrefs('src/data/erpModules')`, `result.targets = buildCrawlTargets({ pageRoutes: listPageRoutes('src/app/[lang]'), menuHrefs: result.menuHrefs })`. `CRAWL_LIMIT` 가 양수면 앞에서 그 개수만.
5. 대상마다 `current = target` 후 `test.step(target, …)`: `page.goto('/ko' + target, { waitUntil: 'domcontentloaded', timeout: 45000 })`(실패면 응답 null 로 계속) → `waitForLoadState('networkidle', { timeout: 15000 })`(실패 무시) → `waitForTimeout(1500)`. 빨간 토스트 `page.locator('[data-sonner-toast][data-type="error"]').allInnerTexts()` 각각 `{ screen, text: trim 앞 200자 }`. 본문 `page.locator('body').innerText()`(실패면 '')로 `findSaasPhrases`, `page.locator('a[href*="/settings/billing"]').count()` — 둘 중 하나라도 있으면 `{ screen, phrases, billingLinks }` push. 사이드바 `page.locator('nav a[href]')` 의 href(`/ko` 접두 제거, pathname+search)·텍스트(trim 앞 80자)를 href 기준 중복 없이 result.sidebar 에 더한다. `screens` 에 `{ target, finalPath: pathname+search, status: 응답?.status() ?? null, mainTextLength: page.locator('main').first().innerText() 의 trim 길이(실패면 0), errorToastCount, blockedCount: 이 화면 동안 늘어난 blockedResponses 수 }`.
6. 끝: `CRAWL_EGRESS_LOG` 파일이 있으면 줄마다 JSON 을 읽어 `host+path` 로 묶어 `{ host, path, count }` 로 serverEgress. `CRAWL_LICENSE_LOG` 파일이 있으면 `{ method, path }` 로 licenseCalls. `CRAWL_SEED_JSON` 파일이 있으면 seed. OUT(`CRAWL_OUT_DIR`, 없으면 `test-results/crawl`)에 `crawl-result.json`(JSON 2칸 들여쓰기)·`crawl-report.md`(renderReport) 를 쓴다.
7. 단언 모드(`CRAWL_ASSERT === '1'`)일 때만 `expect(summarize(result)).toEqual({ blockedResponses: 0, errorToasts: 0, saasHits: 0, externalRequests: 0, serverEgress: 0, pageErrors: 0 })`. 수집 모드는 이 단언을 하지 않는다.

### 6. 새 파일 playwright.crawl.config.ts (글자 그대로)
```ts
import { defineConfig, devices } from '@playwright/test';

// 로컬판 전 화면 크롤 전용 — tests/e2e/crawl/run-crawl.mjs 가 서버를 띄운 뒤 부른다.
export default defineConfig({
  testDir: './tests/e2e/crawl',
  testMatch: 'crawl.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 3 * 60 * 60 * 1000,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3210',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

### 7. playwright.config.ts:8 — 크롤 폴더 제외
지금의 `  testIgnore: ['**/known-defects/**'],` 를 `  testIgnore: ['**/known-defects/**', '**/crawl/**'],` 로 바꾼다(그 밖 줄 변경 없음).

### 8. package.json:20 — 실행 스크립트
`        "test:e2e": "playwright test",` 바로 아래 줄에 `        "test:crawl": "node tests/e2e/crawl/run-crawl.mjs",` 를 넣는다(들여쓰기 8칸, 그 밖 줄 변경 없음, package-lock.json 은 건드리지 않음).

### 9. verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
`git add tests/e2e/crawl playwright.crawl.config.ts playwright.config.ts package.json PLAN.md REPORT_E2E-C1.md`
git commit -m "E2E-C1: 로컬판 전 화면 크롤(수집·단언 모드) 도구"

## 허용
- REPORT_E2E-C1.md 에 만든 파일 목록·각 파일 줄 수·verify 결과 마지막 10줄을 적는 것.
- crawlLib.mjs 안에 export 하지 않는 작은 도우미 함수(칸 이스케이프·표 만들기)를 두는 것.

## 금지
- owns 밖 파일 수정 금지 — 특히 `scripts/db/migrate.mjs:121`(트리거 코드 삭제·수정 금지, 이 계약은 그 파일을 쓰지 않는 경로로 끈다), `ops/local-installer/launcher.mjs:24`(import 만), `src/**` 전부, `package-lock.json`, 기존 `tests/e2e/**/*.spec.ts`, 옛 보고서(커밋 전 `git diff --quiet -- REPORT_E2E-0.md` 가 exit 0 이어야 한다).
- `package.json`·`tests/e2e/crawl/*` 에 `COBIL_TEST_GRANT_ALL_MODULES` 를 값으로 넣는 것 금지(run-crawl.mjs 는 서버 env 에서 그 키를 delete 만 한다) — `tests/pg/pgr65a_module_guard.test.ts:115` 가 package.json 을 검사한다.
- 할 일 1번 시험 12개의 이름·단언 삭제·완화·skip 금지. 기대값을 구현에 맞춰 바꾸지 않는다.
- 시험 감지 분기 금지(`process.env.NODE_TEST`·스택 검사로 다른 값 내기).
- 수집 모드에서 결함을 찾았다고 시험을 실패시키거나, 단언 모드에서 단언을 빼는 것 금지.
- egressLog 가 요청을 막거나 바꾸는 것 금지(기록만). 쿼리·본문·헤더·비밀번호를 파일·stdout 에 남기는 것 금지.
- 실제 외부 주소(license.cobil.kr 포함)로 요청하는 코드 금지 — 라이선스는 가짜 서버만.
- 이 작업에서 크롤 자체(run-crawl.mjs)를 실행하지 않는다(리눅스 노트북 전용, 클로드가 따로 돌린다). 개발 서버·next build 를 띄우지 않는다.
