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
import * as crawlLib from './crawlLib.mjs';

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

test('crawl.spec.ts 는 빨간 토스트를 뜨는 즉시 Node 로 넘긴다', () => {
  const text = fs.readFileSync(path.join(here, 'crawl.spec.ts'), 'utf8');
  assert.ok(text.includes("await page.exposeFunction('__crawlErrToast',"), '즉시 전달 바인딩 없음');
  assert.ok(!text.includes('__crawlErrToasts'), '옛 화면별 배열 수집이 남아 있음');
  assert.ok(text.includes('errorToastCount: result.errorToasts.filter((r) => r.screen === target).length,'), '화면별 토스트 수가 기록 기준이 아님');
});
