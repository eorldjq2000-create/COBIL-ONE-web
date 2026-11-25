import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
  listPageRoutes, listMenuHrefs, buildCrawlTargets, isAllowedHost,
  isBlockedStatus, findSaasPhrases, summarize, renderReport, navFailureReason,
} from './crawlLib.mjs';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('로컬판 전 화면 크롤', async ({ page }) => {
  test.setTimeout(3 * 60 * 60 * 1000);
  const result = {
    startedAt: new Date().toISOString(),
    mode: process.env.CRAWL_ASSERT === '1' ? 'assert' : 'collect',
    targets: [], menuHrefs: [], sidebar: [], screens: [],
    blockedResponses: [], errorToasts: [], saasHits: [],
    externalRequests: [], serverEgress: [], pageErrors: [],
    licenseCalls: [], navFailures: [], seed: null,
  };
  let current = '(login)';
  const pending: Promise<void>[] = [];
  const settle = async () => { await Promise.allSettled(pending.splice(0)); };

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

  page.on('request', (req) => {
    const url = req.url();
    if (isAllowedHost(url, process.env.LICENSE_SERVER_URL)) return;
    try {
      const u = new URL(url);
      result.externalRequests.push({ screen: current, host: u.hostname, path: u.pathname, type: req.resourceType() });
    } catch { /* ignore */ }
  });

  page.on('pageerror', (err) => {
    result.pageErrors.push({ screen: current, message: String(err.message || err).slice(0, 300) });
  });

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

  await page.goto('/ko/login');
  await page.locator('#login-email').fill(process.env.CRAWL_EMAIL || '');
  await page.locator('#login-password').fill(process.env.CRAWL_PASSWORD || '');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  try {
    await page.waitForURL(/\/ko\/dashboard/, { timeout: 60000 });
  } catch {
    throw new Error('로그인 실패: ' + page.url());
  }

  result.menuHrefs = listMenuHrefs('src/data/erpModules');
  const allTargets = buildCrawlTargets({ pageRoutes: listPageRoutes('src/app/[lang]'), menuHrefs: result.menuHrefs });
  const limit = Number(process.env.CRAWL_LIMIT);
  result.targets = limit > 0 ? allTargets.slice(0, limit) : allTargets;

  const sidebarSeen = new Set();
  for (const target of result.targets) {
    current = target;
    await test.step(target, async () => {
      let gotoFailed = false;
      let resp = null;
      try {
        resp = await page.goto('/ko' + target, { waitUntil: 'domcontentloaded', timeout: 45000 });
      } catch { gotoFailed = true; }
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1500);

      const toasts: string[] = await page.evaluate(() => {
        const w = window as unknown as { __crawlErrToasts?: string[] };
        return (w.__crawlErrToasts ?? []).splice(0);
      }).catch(() => []);
      for (const t of toasts) result.errorToasts.push({ screen: target, text: t });

      const bodyText = await page.locator('body').innerText().catch(() => '');
      const phrases = findSaasPhrases(bodyText);
      const billingLinks = await page.locator('a[href*="/settings/billing"]').count().catch(() => 0);
      if (phrases.length || billingLinks > 0) result.saasHits.push({ screen: target, phrases, billingLinks });

      const navLinks = await page.locator('nav a[href]').evaluateAll((els) =>
        els.map((el) => ({ href: el.getAttribute('href') || '', text: (el.textContent || '').trim().slice(0, 80) })),
      ).catch(() => []);
      for (const l of navLinks) {
        try {
          const u = new URL(l.href, 'http://127.0.0.1');
          const norm = (u.pathname + u.search).replace(/^\/ko(?=\/|$)/, '') || '/';
          if (!sidebarSeen.has(norm)) {
            sidebarSeen.add(norm);
            result.sidebar.push({ href: norm, text: l.text });
          }
        } catch { /* ignore */ }
      }

      const mainText = await page.locator('main').first().innerText().catch(() => '');
      await settle();
      const curUrl = new URL(page.url());
      const reason = navFailureReason({ gotoFailed, status: resp?.status() ?? null, finalPath: curUrl.pathname });
      if (reason) result.navFailures.push({ target, finalPath: curUrl.pathname + curUrl.search, reason });
      result.screens.push({
        target,
        finalPath: curUrl.pathname + curUrl.search,
        status: resp?.status() ?? null,
        mainTextLength: mainText.trim().length,
        errorToastCount: toasts.length,
        blockedCount: result.blockedResponses.filter((r) => r.screen === target).length,
      });
    });
  }

  await settle();
  const readJsonl = (p) => (p && fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const egressMap = new Map();
  for (const e of readJsonl(process.env.CRAWL_EGRESS_LOG)) {
    const k = `${e.host}\0${e.path}`;
    const prev = egressMap.get(k);
    if (prev) prev.count += 1;
    else egressMap.set(k, { host: e.host, path: e.path, count: 1 });
  }
  result.serverEgress = [...egressMap.values()];
  result.licenseCalls = readJsonl(process.env.CRAWL_LICENSE_LOG).map((l) => ({ method: l.method, path: l.path }));
  if (process.env.CRAWL_SEED_JSON && fs.existsSync(process.env.CRAWL_SEED_JSON)) {
    result.seed = JSON.parse(fs.readFileSync(process.env.CRAWL_SEED_JSON, 'utf8'));
  }

  const outDir = process.env.CRAWL_OUT_DIR || path.join('test-results', 'crawl');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'crawl-result.json'), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(outDir, 'crawl-report.md'), renderReport(result));

  if (process.env.CRAWL_ASSERT === '1') {
    expect(result.navFailures).toEqual([]);
    expect(summarize(result)).toEqual({ blockedResponses: 0, errorToasts: 0, saasHits: 0, externalRequests: 0, serverEgress: 0, pageErrors: 0 });
  }
});
