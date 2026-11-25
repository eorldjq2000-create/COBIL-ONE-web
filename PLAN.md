---
intent: E2E-C1 재시도 — 1차 커밋 200c8a2e 의 크롤 도구 검수에서 확인된 결함 5건 보정. 실행기가 Playwright 를 동기 실행해 같은 프로세스의 가짜 라이선스 서버가 크롤 내내 응답하지 못하고, 차단 응답을 다른 화면에 기록하며, 4초 뒤 사라지는 빨간 토스트를 놓치고, 화면 이동 실패·로그인 복귀를 단언에서 걸러내지 못하고, 포트를 다른 서버가 쓰고 있어도 준비 완료로 본다.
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
owns_source: git ls-files tests/e2e/crawl playwright.crawl.config.ts playwright.config.ts package.json
impact_source: grep -rl --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=.git --exclude-dir=_prod_batches -e crawlLib.mjs -e run-crawl .
tests_checked: grep -rl --exclude-dir=node_modules -e package.json -e playwright.config tests scripts ops src
verify: node --test tests/e2e/crawl/crawl-lib.test.mjs && npx eslint tests/e2e/crawl/crawlLib.mjs tests/e2e/crawl/crawl-lib.test.mjs tests/e2e/crawl/egressLog.mjs tests/e2e/crawl/run-crawl.mjs tests/e2e/crawl/crawl.spec.ts playwright.crawl.config.ts playwright.config.ts --max-warnings 0 && npx playwright test --config playwright.crawl.config.ts --list
attempt: 2
prior_failure: 1차 계약이 run-crawl.mjs 에 spawnSync 를 지시해 가짜 라이선스 서버의 이벤트 루프를 막았고, 응답 처리·토스트 수집·이동 실패 판정 규칙을 계약에 적지 않아 조용히 0건으로 통과할 수 있었다([조사]).
open:
  - none
---

# E2E-C1 — 크롤 도구 검수 보정(attempt 2)

이 계약은 1차 커밋 200c8a2e 위에서 tests/e2e/crawl 의 세 파일과 시험 파일만 고친다. 앱 코드(`src/**`)·마이그레이션·설치기는 한 줄도 고치지 않는다.
BOM 없이 UTF-8, 각 파일 199줄 이하, 한글은 파일 편집 도구로(셸 echo 금지). `crawlLib.mjs` 에 최상위 await 금지.
기존 시험 12개는 이름·단언을 그대로 둔다. 이 계약은 시험 2개를 더해 14개가 된다.

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — tests/e2e/crawl/crawl-lib.test.mjs
1-1. tests/e2e/crawl/crawl-lib.test.mjs:10 의 지금 글자 `  isBlockedStatus, findSaasPhrases, summarize, renderReport, startFakeLicenseServer,` 는 그대로 두고, 같은 파일의 `} from './crawlLib.mjs';` 줄 바로 아래에 다음 한 줄을 넣는다.
```js
import * as crawlLib from './crawlLib.mjs';
```
1-2. 파일 끝 시험 `test('playwright.config.ts 가 크롤 폴더를 일반 e2e 에서 뺀다', () => {`(tests/e2e/crawl/crawl-lib.test.mjs:127) 블록이 끝난 `});` 줄 뒤에 빈 줄 하나와 아래 두 시험을 글자 그대로 붙인다.
```js
test('navFailureReason: 이동 실패·응답 없음·4xx/5xx·로그인 복귀만 사유를 낸다', () => {
  assert.equal(typeof crawlLib.navFailureReason, 'function', 'navFailureReason 없음');
  const r = crawlLib.navFailureReason;
  assert.equal(r({ gotoFailed: true, status: 200, finalPath: '/ko/finance' }), 'goto 실패');
  assert.equal(r({ gotoFailed: false, status: null, finalPath: '/ko/finance' }), '응답 없음');
  assert.equal(r({ gotoFailed: false, status: 404, finalPath: '/ko/x' }), '응답 404');
  assert.equal(r({ gotoFailed: false, status: 500, finalPath: '/ko/x' }), '응답 500');
  assert.equal(r({ gotoFailed: false, status: 200, finalPath: '/ko/login' }), '로그인으로 돌아감');
  assert.equal(r({ gotoFailed: false, status: 200, finalPath: '/ko/loginx' }), null);
  assert.equal(r({ gotoFailed: false, status: 304, finalPath: '/ko/finance' }), null);
});

test('renderReport: 이동 실패 절과 요약 행', () => {
  assert.ok(renderReport(sample()).includes('## 이동 실패\n\n- 없음'), '이동 실패 절 없음');
  const md = renderReport({ ...sample(), navFailures: [{ target: '/x', finalPath: '/ko/login', reason: '로그인으로 돌아감' }] });
  assert.ok(md.includes('| 이동 실패 | 1 |'), '이동 실패 요약 행 없음');
  assert.ok(md.includes('## 이동 실패\n\n| 대상 | 최종 경로 | 이유 |'), '이동 실패 표 머리 없음');
  assert.ok(md.includes('| /x | /ko/login | 로그인으로 돌아감 |'), '이동 실패 행 없음');
});
```

### 2. tests/e2e/crawl/crawlLib.mjs — 판정 함수와 보고서 절
2-1. `export function summarize(result) {` 줄 바로 위에 아래 함수를 넣는다(빈 줄 하나로 구분).
```js
export function navFailureReason({ gotoFailed, status, finalPath }) {
  if (gotoFailed) return 'goto 실패';
  if (status === null || status === undefined) return '응답 없음';
  if (status >= 400) return `응답 ${status}`;
  if (/(^|\/)login(\/|$)/.test(finalPath)) return '로그인으로 돌아감';
  return null;
}
```
2-2. tests/e2e/crawl/crawlLib.mjs:111 지금 글자 `      ['페이지 오류', s.pageErrors],` 바로 아래 줄에 `      ['이동 실패', (result.navFailures ?? []).length],` 를 넣는다.
2-3. tests/e2e/crawl/crawlLib.mjs:118 지금 글자 `    sec('페이지 오류', table(['화면', '메시지'], result.pageErrors.map((r) => [r.screen, r.message]))),` 바로 아래 줄에 다음 한 줄을 넣는다.
```js
    sec('이동 실패', table(['대상', '최종 경로', '이유'], (result.navFailures ?? []).map((r) => [r.target, r.finalPath, r.reason]))),
```
`summarize` 는 바꾸지 않는다(기존 시험 'summarize: 항목별 건수' 의 deepEqual 유지).

### 3. tests/e2e/crawl/crawl.spec.ts — 응답·토스트·이동 실패
3-1. import 목록(4~7줄)의 `  isBlockedStatus, findSaasPhrases, summarize, renderReport,` 를 `  isBlockedStatus, findSaasPhrases, summarize, renderReport, navFailureReason,` 로 바꾼다.
3-2. result 객체의 `    licenseCalls: [], seed: null,` 를 `    licenseCalls: [], navFailures: [], seed: null,` 로 바꾼다.
3-3. tests/e2e/crawl/crawl.spec.ts:21 `  let current = '(login)';` 바로 아래에 두 줄을 넣는다.
```ts
  const pending: Promise<void>[] = [];
  const settle = async () => { await Promise.allSettled(pending.splice(0)); };
```
3-4. tests/e2e/crawl/crawl.spec.ts:23 `  page.on('response', async (res) => {` 로 시작해 tests/e2e/crawl/crawl.spec.ts:32 `    result.blockedResponses.push({ screen: current, method: res.request().method(), path: new URL(url).pathname, status, code });` 다음 `  });` 로 끝나는 블록 전체를 아래로 바꾼다(화면 이름·메서드는 await 전에 잡는다).
```ts
  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (!isBlockedStatus(status, url)) return;
    const screen = current;
    const method = res.request().method();
    pending.push((async () => {
      let code = null;
      try {
        const json = await res.json();
        code = json?.error?.code ?? json?.code ?? null;
      } catch { /* ignore */ }
      result.blockedResponses.push({ screen, method, path: new URL(url).pathname, status, code });
    })());
  });
```
3-5. tests/e2e/crawl/crawl.spec.ts:48 `  await page.goto('/ko/login');` 바로 위에 아래 블록을 넣는다(토스트가 뜨는 순간 기록 — 대기 중 사라져도 놓치지 않는다).
```ts
  await page.addInitScript(() => {
    const w = window as unknown as { __crawlErrToasts: string[] };
    w.__crawlErrToasts = [];
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll('[data-sonner-toast][data-type="error"]').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        w.__crawlErrToasts.push((el.textContent || '').trim().slice(0, 200));
      });
    };
    new MutationObserver(scan).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-type'] });
  });
```
3-6. tests/e2e/crawl/crawl.spec.ts:67 `      const beforeBlocked = result.blockedResponses.length;` 줄을 `      let gotoFailed = false;` 로 바꾼다. 그리고 tests/e2e/crawl/crawl.spec.ts:71 `      } catch { /* continue with null resp */ }` 를 `      } catch { gotoFailed = true; }` 로 바꾼다.
3-7. tests/e2e/crawl/crawl.spec.ts:75 `      const toasts = await page.locator('[data-sonner-toast][data-type="error"]').allInnerTexts().catch(() => []);` 와 :76 `      for (const t of toasts) result.errorToasts.push({ screen: target, text: t.trim().slice(0, 200) });` 두 줄을 아래로 바꾼다.
```ts
      const toasts: string[] = await page.evaluate(() => {
        const w = window as unknown as { __crawlErrToasts?: string[] };
        return (w.__crawlErrToasts ?? []).splice(0);
      }).catch(() => []);
      for (const t of toasts) result.errorToasts.push({ screen: target, text: t });
```
3-8. tests/e2e/crawl/crawl.spec.ts:98 `      const curUrl = new URL(page.url());` 바로 위에 `      await settle();` 한 줄, 바로 아래에 아래 두 줄을 넣는다.
```ts
      const reason = navFailureReason({ gotoFailed, status: resp?.status() ?? null, finalPath: curUrl.pathname });
      if (reason) result.navFailures.push({ target, finalPath: curUrl.pathname + curUrl.search, reason });
```
3-9. tests/e2e/crawl/crawl.spec.ts:105 `        blockedCount: result.blockedResponses.length - beforeBlocked,` 를 `        blockedCount: result.blockedResponses.filter((r) => r.screen === target).length,` 로 바꾼다.
3-10. tests/e2e/crawl/crawl.spec.ts:110 `  const readJsonl = (p) =>` 로 시작하는 줄 바로 위에 `  await settle();` 한 줄을 넣는다.
3-11. tests/e2e/crawl/crawl.spec.ts:130 `    expect(summarize(result)).toEqual({ blockedResponses: 0, errorToasts: 0, saasHits: 0, externalRequests: 0, serverEgress: 0, pageErrors: 0 });` 바로 위에 `    expect(result.navFailures).toEqual([]);` 한 줄을 넣는다(단언 모드 블록 안). 수집 모드 동작은 바꾸지 않는다.

### 4. tests/e2e/crawl/run-crawl.mjs — 비동기 실행·서버 생존·포트 확인
4-1. tests/e2e/crawl/run-crawl.mjs:80 `  const baseUrl =` 로 시작하는 줄을(글자는 바꾸지 않고) :76 `  const logFd = fs.openSync(path.join(OUT, 'server.log'), 'a');` 줄 바로 위로 옮기고, 옮긴 줄 바로 아래(logFd 줄 위)에 두 줄을 넣는다.
```js
  const portBusy = await fetch(`${baseUrl}/`).then(() => true, () => false);
  if (portBusy) throw new Error(`포트 ${APP_PORT} 를 이미 다른 프로세스가 쓴다`);
```
4-2. tests/e2e/crawl/run-crawl.mjs:81 `  for (let i = 0; i < 180; i++) {` 바로 아래 줄(반복문 첫 줄)에 넣는다.
```js
    if (serverProc.exitCode !== null) throw new Error(`서버가 기동 중 종료됨(${serverProc.exitCode})`);
```
4-3. tests/e2e/crawl/run-crawl.mjs:112 `  const pw = spawnSync(npx, ['playwright', 'test', '--config', 'playwright.crawl.config.ts'], {` 부터 :122 `  exitCode = pw.status ?? 1;` 까지를 아래로 바꾼다(가짜 라이선스 서버가 크롤 내내 응답하도록 비동기 실행 — env 항목은 지금과 같다).
```js
  exitCode = await new Promise((resolve) => {
    const child = spawn(npx, ['playwright', 'test', '--config', 'playwright.crawl.config.ts'], {
      stdio: 'inherit',
      env: {
        ...process.env, E2E_BASE_URL: baseUrl, CRAWL_EMAIL: email, CRAWL_PASSWORD: password,
        CRAWL_OUT_DIR: OUT, CRAWL_SEED_JSON: seedJsonPath,
        CRAWL_EGRESS_LOG: path.join(OUT, 'server-egress.jsonl'),
        CRAWL_LICENSE_LOG: path.join(OUT, 'license-calls.jsonl'),
        LICENSE_SERVER_URL: fakeSrv.url,
      },
    });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
```
`spawnSync` 는 initdb·pg_ctl·빌드에서 계속 쓰므로 import 에서 지우지 않는다.

### 5. REPORT_E2E-C1.md 끝에 `## attempt 2` 절을 붙여 바꾼 파일·줄 수·verify 마지막 10줄을 적는다.

### 6. verify 를 포그라운드로 돌려 exit 0(시험 14개 통과) 확인 후 커밋
`git add tests/e2e/crawl PLAN.md REPORT_E2E-C1.md`
git commit -m "E2E-C1: 크롤 검수 보정(비동기 실행·응답 화면 고정·토스트 즉시 기록·이동 실패 단언·포트 확인)"

## 허용
- REPORT_E2E-C1.md 에 attempt 2 절을 덧붙이는 것.
- 위 블록을 넣으며 들여쓰기를 주변 코드에 맞추는 것.

## 금지
- owns 밖 파일 수정 금지 — 특히 `scripts/db/migrate.mjs:121`, `ops/local-installer/launcher.mjs:24`, `src/**` 전부, `package-lock.json`, 기존 `tests/e2e/**/*.spec.ts`(crawl 폴더 밖), 옛 보고서(커밋 전 `git diff --quiet -- REPORT_E2E-0.md` 가 exit 0 이어야 한다).
- 기존 시험 12개와 새 시험 2개의 이름·단언 삭제·완화·skip 금지. 기대값을 구현에 맞춰 바꾸지 않는다. `summarize` 반환 키를 바꾸지 않는다.
- 시험 감지 분기 금지(`process.env.NODE_TEST`·스택 검사로 다른 값 내기).
- 수집 모드에서 결함·이동 실패를 이유로 시험을 실패시키는 것, 단언 모드에서 단언을 빼는 것 금지.
- egressLog.mjs 수정 금지(이번 보정 대상 아님). 요청을 막거나 바꾸는 코드, 쿼리·본문·헤더·비밀번호를 파일·stdout 에 남기는 코드 금지.
- `package.json`·`tests/e2e/crawl/*` 에 `COBIL_TEST_GRANT_ALL_MODULES` 를 값으로 넣는 것 금지(run-crawl.mjs 는 서버 env 에서 그 키를 delete 만 한다) — `tests/pg/pgr65a_module_guard.test.ts:115` 가 package.json 을 검사한다.
- 실제 외부 주소(license.cobil.kr 포함)로 요청하는 코드 금지.
- 이 작업에서 크롤 자체(run-crawl.mjs)를 실행하지 않는다. 개발 서버·next build 를 띄우지 않는다.
