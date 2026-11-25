---
intent: E2E-C1 재시도 3 — 2차 커밋 677c2f3b 검수에서 남은 2건 보정. 빨간 토스트를 화면마다 한 번만 페이지 배열에서 꺼내므로 꺼낸 뒤 다음 이동까지 뜬 토스트와 새로고침·리다이렉트로 지워진 기록을 놓친다. 그리고 계약 5번의 REPORT attempt 2 절이 빠졌다.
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
attempt: 3
prior_failure: 2차 계약이 토스트를 페이지 안 배열에 모았다가 화면마다 한 번 꺼내라고 지시해 꺼낸 뒤·새로고침 뒤 토스트가 빠지고, 보고서 절 쓰기를 검사할 장치가 없어 빠졌다([조사]).
open:
  - none
---

# E2E-C1 — 빨간 토스트 즉시 전달·보고서 절(attempt 3)

이 계약은 tests/e2e/crawl/crawl.spec.ts·tests/e2e/crawl/crawl-lib.test.mjs·REPORT_E2E-C1.md 만 고친다. 앱 코드(`src/**`)는 한 줄도 고치지 않는다.
BOM 없이 UTF-8, 각 파일 199줄 이하, 한글은 파일 편집 도구로(셸 echo 금지).
기존 시험 14개는 이름·단언을 그대로 둔다. 이 계약은 시험 1개를 더해 15개가 된다.

## 할 일 (순서대로)

### 0. 먼저 한 줄로 답하라: 이 작업이 파일 편집 + CLI 만으로 가능한가 yes/no

### 1. 실패하는 시험 먼저 — tests/e2e/crawl/crawl-lib.test.mjs 끝에 붙인다
파일 마지막 시험 `test('renderReport: 이동 실패 절과 요약 행', () => {` 블록이 끝난 `});` 줄 뒤에 빈 줄 하나와 아래 시험을 글자 그대로 붙인다.
```js
test('crawl.spec.ts 는 빨간 토스트를 뜨는 즉시 Node 로 넘긴다', () => {
  const text = fs.readFileSync(path.join(here, 'crawl.spec.ts'), 'utf8');
  assert.ok(text.includes("await page.exposeFunction('__crawlErrToast',"), '즉시 전달 바인딩 없음');
  assert.ok(!text.includes('__crawlErrToasts'), '옛 화면별 배열 수집이 남아 있음');
  assert.ok(text.includes('errorToastCount: result.errorToasts.filter((r) => r.screen === target).length,'), '화면별 토스트 수가 기록 기준이 아님');
});
```

### 2. tests/e2e/crawl/crawl.spec.ts:54 블록 바꾸기
tests/e2e/crawl/crawl.spec.ts:54 `  await page.addInitScript(() => {` 로 시작해 그 블록의 닫는 줄(66번 줄, `new MutationObserver(scan).observe(` 줄 바로 다음 줄)로 끝나는 13줄, `__crawlErrToasts` 를 쓰는 블록 전체를 아래로 바꾼다.
```ts
  await page.exposeFunction('__crawlErrToast', (text: string) => {
    result.errorToasts.push({ screen: current, text });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __crawlErrToast?: (t: string) => void };
    const seen = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll('[data-sonner-toast][data-type="error"]').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        w.__crawlErrToast?.((el.textContent || '').trim().slice(0, 200));
      });
    };
    new MutationObserver(scan).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-type'] });
  });
```

### 3. tests/e2e/crawl/crawl.spec.ts:95 화면별 꺼내기 지우기
tests/e2e/crawl/crawl.spec.ts:95 `      const toasts: string[] = await page.evaluate(() => {` 부터 tests/e2e/crawl/crawl.spec.ts:99 `      for (const t of toasts) result.errorToasts.push({ screen: target, text: t });` 까지 5줄을 지운다(토스트는 2번 바인딩이 이미 result.errorToasts 에 넣는다). 그 아래 빈 줄 하나도 지운다.

### 4. tests/e2e/crawl/crawl.spec.ts:130 화면별 토스트 수
tests/e2e/crawl/crawl.spec.ts:130 `        errorToastCount: toasts.length,` 를 `        errorToastCount: result.errorToasts.filter((r) => r.screen === target).length,` 로 바꾼다.

### 5. REPORT_E2E-C1.md 끝에 절 두 개를 붙인다
`## attempt 2` 절(2차 커밋 677c2f3b 가 바꾼 파일 4개 이름과 각 파일 줄 수 — `wc -l` 결과)과 `## attempt 3` 절(이번에 바꾼 파일과 줄 수, verify 결과 마지막 10줄)을 붙인다. 이 파일을 커밋에 반드시 넣는다.

### 6. verify 를 포그라운드로 돌려 exit 0(시험 15개 통과) 확인 후 커밋
`git add tests/e2e/crawl PLAN.md REPORT_E2E-C1.md`
git commit -m "E2E-C1: 빨간 토스트 즉시 전달(exposeFunction)·보고서 attempt 2·3 절"

## 허용
- REPORT_E2E-C1.md 에 절을 덧붙이는 것.
- 위 블록을 넣으며 들여쓰기를 주변 코드에 맞추는 것.

## 금지
- owns 밖 파일 수정 금지 — 특히 `scripts/db/migrate.mjs:121`, `ops/local-installer/launcher.mjs:24`, `src/**` 전부, `package-lock.json`, 기존 `tests/e2e/**/*.spec.ts`(crawl 폴더 밖), 옛 보고서(커밋 전 `git diff --quiet -- REPORT_E2E-0.md` 가 exit 0 이어야 한다).
- 이번에 고치지 않는 파일(crawlLib.mjs·egressLog.mjs·run-crawl.mjs·playwright 설정·package.json)은 한 글자도 바꾸지 않는다.
- 기존 시험 14개와 새 시험 1개의 이름·단언 삭제·완화·skip 금지. 기대값을 구현에 맞춰 바꾸지 않는다.
- 시험 감지 분기 금지(`process.env.NODE_TEST`·스택 검사로 다른 값 내기).
- 수집 모드에서 결함을 이유로 시험을 실패시키는 것, 단언 모드(`CRAWL_ASSERT`)의 두 expect 를 빼는 것 금지.
- 실제 외부 주소로 요청하는 코드 금지. 크롤·개발 서버·next build 를 띄우지 않는다.
