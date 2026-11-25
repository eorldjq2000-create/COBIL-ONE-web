import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

export const EXCLUDED_PREFIXES = ['/login', '/register', '/register-staff', '/join-company', '/forgot-password', '/verify-email', '/mfa-recovery', '/auth', '/apply', '/terms', '/privacy', '/refund', '/unauthorized', '/forbidden', '/pending-approval', '/maintenance-preview', '/portal'];
export const SAAS_PHRASES = ['구독', '요금제', '플랜 업그레이드', '업그레이드', '무료 체험', '결제 수단', '토큰 구매', 'Firebase', 'SaaS'];

export function listPageRoutes(appDir) {
  const routes = new Set();
  const walk = (dir, segs) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.isDirectory()) walk(path.join(dir, ent.name), [...segs, ent.name]);
      else if (ent.isFile() && ent.name === 'page.tsx') {
        const out = [];
        let skip = false;
        for (const s of segs) {
          if (s.startsWith('(') && s.endsWith(')')) continue;
          if (s.startsWith('[[...')) break;
          if (s.startsWith('[')) { skip = true; break; }
          out.push(s);
        }
        if (!skip) routes.add(out.length ? '/' + out.join('/') : '/');
      }
    }
  };
  walk(appDir, []);
  return [...routes].sort();
}

export function isExcludedRoute(route) {
  const p = route.split('?')[0];
  if (p === '/') return true;
  return EXCLUDED_PREFIXES.some((x) => p === x || p.startsWith(x + '/'));
}

export function listMenuHrefs(dataDir) {
  const hrefs = new Set();
  for (const ent of fs.readdirSync(dataDir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith('.ts') || ent.name.endsWith('.test.ts')) continue;
    const text = fs.readFileSync(path.join(dataDir, ent.name), 'utf8');
    const re = /href:\s*["'`]([^"'`]+)["'`]/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (m[1].startsWith('/')) hrefs.add(m[1]);
    }
  }
  return [...hrefs].sort();
}

export function buildCrawlTargets({ pageRoutes, menuHrefs }) {
  const set = new Set([...pageRoutes, ...menuHrefs]);
  return [...set].filter((r) => !isExcludedRoute(r)).sort();
}

export function isAllowedHost(urlString, licenseServerUrl) {
  if (/^(data|blob|about):/.test(urlString)) return true;
  try {
    const h = new URL(urlString).hostname;
    if (h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1') return true;
    if (licenseServerUrl && h === new URL(licenseServerUrl).hostname) return true;
    return false;
  } catch {
    return false;
  }
}

export function isBlockedStatus(status, url) {
  if (status === 403 || status === 409 || status === 410 || status >= 500) return true;
  if (status === 404) {
    try { return new URL(url).pathname.startsWith('/api/'); } catch { return false; }
  }
  return false;
}

export function findSaasPhrases(text) {
  return SAAS_PHRASES.filter((p) => text.includes(p));
}

export function navFailureReason({ gotoFailed, status, finalPath }) {
  if (gotoFailed) return 'goto 실패';
  if (status === null || status === undefined) return '응답 없음';
  if (status >= 400) return `응답 ${status}`;
  if (/(^|\/)login(\/|$)/.test(finalPath)) return '로그인으로 돌아감';
  return null;
}

export function summarize(result) {
  return {
    blockedResponses: result.blockedResponses.length,
    errorToasts: result.errorToasts.length,
    saasHits: result.saasHits.length,
    externalRequests: result.externalRequests.length,
    serverEgress: result.serverEgress.length,
    pageErrors: result.pageErrors.length,
  };
}

const esc = (v) => String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const table = (headers, rows) => {
  if (!rows.length) return '- 없음';
  const head = `| ${headers.join(' | ')} |`;
  const sep = `|${headers.map(() => '---').join('|')}|`;
  return [head, sep, ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`)].join('\n');
};

export function renderReport(result) {
  const s = summarize(result);
  const seen = new Set(result.sidebar.map((x) => x.href));
  const missing = result.menuHrefs.filter((h) => !seen.has(h));
  const sec = (title, body) => `## ${title}\n\n${body}`;
  return [
    '# 전 화면 크롤 결과',
    `- 실행: ${result.startedAt} · 대상 ${result.targets.length}개 · 모드 ${result.mode}`,
    sec('요약', table(['항목', '건수'], [
      ['차단 응답(403·409·410·5xx·API 404)', s.blockedResponses],
      ['빨간 토스트', s.errorToasts],
      ['SaaS 잔재 화면', s.saasHits],
      ['외부 요청(브라우저)', s.externalRequests],
      ['외부 요청(서버)', s.serverEgress],
      ['페이지 오류', s.pageErrors],
      ['이동 실패', (result.navFailures ?? []).length],
    ])),
    sec('차단 응답', table(['화면', '메서드', '경로', '상태', '코드'], result.blockedResponses.map((r) => [r.screen, r.method, r.path, r.status, r.code ?? '-']))),
    sec('빨간 토스트', table(['화면', '문구'], result.errorToasts.map((r) => [r.screen, r.text]))),
    sec('SaaS 잔재', table(['화면', '문구', '결제 링크 수'], result.saasHits.map((r) => [r.screen, r.phrases.join(', '), r.billingLinks]))),
    sec('외부 요청(브라우저)', table(['화면', '호스트', '경로', '종류'], result.externalRequests.map((r) => [r.screen, r.host, r.path, r.type]))),
    sec('외부 요청(서버)', table(['호스트', '경로', '횟수'], result.serverEgress.map((r) => [r.host, r.path, r.count]))),
    sec('페이지 오류', table(['화면', '메시지'], result.pageErrors.map((r) => [r.screen, r.message]))),
    sec('이동 실패', table(['대상', '최종 경로', '이유'], (result.navFailures ?? []).map((r) => [r.target, r.finalPath, r.reason]))),
    sec('화면별', table(['대상', '최종 경로', '응답', '본문 글자 수', '빈 화면 후보', '차단 응답 수'], result.screens.map((r) => [r.target, r.finalPath, r.status ?? '-', r.mainTextLength, r.mainTextLength < 20 ? '예' : '아니오', r.blockedCount]))),
    sec('사이드바 항목', table(['경로', '이름'], result.sidebar.map((r) => [r.href, r.text]))),
    sec('사이드바에 안 보인 메뉴', missing.length ? missing.map((h) => `- ${h}`).join('\n') : '- 없음'),
    sec('라이선스 서버 호출', table(['메서드', '경로'], result.licenseCalls.map((r) => [r.method, r.path]))),
    sec('시드 상태', '```json\n' + JSON.stringify(result.seed, null, 2) + '\n```'),
  ].join('\n\n');
}

export function startFakeLicenseServer({ logFile, port = 0 }) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
        fs.appendFileSync(logFile, JSON.stringify({ method: req.method, path: pathname, at: new Date().toISOString() }) + '\n');
        res.setHeader('content-type', 'application/json');
        if (req.method === 'POST' && pathname === '/api/v1/license/activate') {
          res.statusCode = 200;
          res.end('{"ok":true,"data":{"activated":true}}');
        } else if (req.method === 'POST' && pathname === '/api/v1/auth/verify') {
          res.statusCode = 401;
          res.end('{"ok":false,"error":{"code":"INVALID_TOKEN"}}');
        } else {
          res.statusCode = 404;
          res.end('{"ok":false,"error":{"code":"NOT_FOUND"}}');
        }
      });
    });
    srv.on('error', reject);
    srv.listen(port, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => srv.close(() => r())),
      });
    });
  });
}
