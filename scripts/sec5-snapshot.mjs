import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { execSync } from 'node:child_process';
import { withNextStart } from './sec5-server.mjs';

function resolvePathWithGitFallback(inputPath) {
  if (!inputPath) return inputPath;
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(path.dirname(resolved))) {
    try {
      const gitCommonDir = execSync('git rev-parse --git-common-dir', { encoding: 'utf-8' }).trim();
      return path.resolve(gitCommonDir, path.basename(inputPath));
    } catch {}
  }
  return resolved;
}

const ALLOWED_NAMES = new Set([
  'page', 'route', 'layout', 'loading', 'error', 'not-found',
  'global-error', 'global-not-found', 'template', 'default',
  'manifest', 'robots', 'sitemap'
]);

function getRouteFiles(dir = 'src/app', baseDir = 'src/app') {
  let files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(getRouteFiles(full, baseDir));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      const name = entry.name.slice(0, -ext.length || undefined);
      if (ALLOWED_NAMES.has(name) || entry.name.startsWith('favicon')) {
        files.push('src/app/' + path.relative(baseDir, full).replace(/\\/g, '/'));
      }
    }
  }
  return files.sort();
}

function getManifestKeys() {
  const p = path.resolve('.next/app-path-routes-manifest.json');
  if (!fs.existsSync(p)) throw new Error('.next/app-path-routes-manifest.json missing. Run next build first.');
  return Object.keys(JSON.parse(fs.readFileSync(p, 'utf-8'))).sort();
}

function parseHeadElements(headHtml) {
  const elements = [];
  const EXCLUDED_ATTRS = new Set(['nonce', 'data-precedence', 'fetchpriority']);
  const titleMatch = headHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) elements.push(`<title text="${titleMatch[1].trim()}">`);
  const tagRegex = /<(meta|link)\b([^>]*)\/?>/gi;
  let match;
  while ((match = tagRegex.exec(headHtml)) !== null) {
    const tagName = match[1].toLowerCase();
    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)(?:=(?:["']([^"']*)["']|([^\s>]+)))?/g;
    let m;
    while ((m = attrRegex.exec(match[2])) !== null) {
      attrs[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : '');
    }
    if (attrs.href?.includes('/_next/') || attrs.src?.includes('/_next/') || attrs.name?.startsWith('next-')) continue;
    const sorted = Object.keys(attrs)
      .filter((k) => !EXCLUDED_ATTRS.has(k))
      .sort()
      .map((k) => `${k}=${attrs[k]}`);
    elements.push(`<${tagName} ${sorted.join(' ')}>`);
  }
  return elements.sort();
}

const TARGET_URLS = [
  '/ko', '/en', '/ja', '/zh', '/ko/login', '/ko/' + encodeURIComponent('없는경로'),
  '/a/b/c/d', '/' + encodeURIComponent('없는파일.png'), '/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/favicon.ico',
];

async function capturePages(baseUrl) {
  const pages = {};
  for (const url of TARGET_URLS) {
    const res = await fetch(`${baseUrl}${url}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'ko' },
      redirect: 'manual',
    });
    const locHeader = res.headers.get('location');
    let location = null;
    if (locHeader) {
      try { location = new URL(locHeader, baseUrl).pathname; } catch { location = locHeader; }
    }
    let html = null;
    const ct = res.headers.get('content-type') || '';
    if (res.status === 200 && ct.includes('text/html')) {
      const text = await res.text();
      let htmlAttrs = null;
      const htmlMatch = text.match(/<html\b([^>]*)>/i);
      if (htmlMatch) {
        const getAttr = (n) => (htmlMatch[1].match(new RegExp(`\\b${n}=["']([^"']*)["']`, 'i')) || [])[1] || null;
        htmlAttrs = { lang: getAttr('lang'), translate: getAttr('translate'), class: getAttr('class') };
      }
      const bodyMatch = text.match(/<body\b[^>]*\bclass=["']([^"']*)["']/i);
      const bodyClass = bodyMatch ? bodyMatch[1].replace(/__variable_[0-9a-f]+/g, '__variable_X').replace(/__className_[0-9a-f]+/g, '__className_X') : null;
      const headMatch = text.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
      const heads = parseHeadElements(headMatch ? headMatch[1] : '');
      const portoneIdx = text.indexOf('cdn.portone.io');
      const chunkIdx = text.indexOf('/_next/static/chunks');
      const portoneBeforeFirstChunk = portoneIdx !== -1 && chunkIdx !== -1 ? portoneIdx < chunkIdx : false;
      html = { htmlAttrs, bodyClass, heads, portoneBeforeFirstChunk };
    }
    pages[url] = { status: res.status, location, html };
  }
  return pages;
}

export async function takeSnapshot() {
  const routeFiles = getRouteFiles();
  const manifestKeys = getManifestKeys();
  const pages = await withNextStart(capturePages);
  return { routeFiles, manifestKeys, pages };
}

function compare(baseline, current) {
  const diffs = [];
  const ALLOWED_ADDED = new Set([
    'src/app/driver/layout.tsx', 'src/app/driver/page.tsx',
    'src/app/driver/not-found.tsx', 'src/app/global-not-found.tsx',
    'src/app/[lang]/not-found.tsx',
  ]);
  const baseRoutes = new Set(baseline.routeFiles);
  const currRoutes = new Set(current.routeFiles);
  for (const r of baseline.routeFiles) {
    if (!currRoutes.has(r) && r !== 'src/app/layout.tsx') diffs.push(`routeFiles unexpected removed: ${r}`);
  }
  if (baseRoutes.has('src/app/layout.tsx') && currRoutes.has('src/app/layout.tsx')) {
    diffs.push(`routeFiles layout.tsx was not removed`);
  }
  for (const r of current.routeFiles) {
    if (!baseRoutes.has(r) && !ALLOWED_ADDED.has(r)) diffs.push(`routeFiles unexpected added: ${r}`);
  }
  const baseKeys = new Set(baseline.manifestKeys);
  const currKeys = new Set(current.manifestKeys);
  for (const k of baseline.manifestKeys) {
    if (!currKeys.has(k) && !k.includes('not-found')) diffs.push(`manifestKeys unexpected removed: ${k}`);
  }
  for (const k of current.manifestKeys) {
    if (!baseKeys.has(k) && !k.includes('driver') && !k.includes('not-found')) diffs.push(`manifestKeys unexpected added: ${k}`);
  }
  for (const u of TARGET_URLS) {
    const bp = baseline.pages[u];
    const cp = current.pages[u];
    if (!bp || !cp) { diffs.push(`pages missing entry for ${u}`); continue; }
    if (bp.status !== cp.status) diffs.push(`pages[${u}] status: ${bp.status} vs ${cp.status}`);
    if (bp.location !== cp.location) diffs.push(`pages[${u}] location: ${bp.location} vs ${cp.location}`);
    if (bp.html && cp.html) {
      if (JSON.stringify(bp.html.htmlAttrs) !== JSON.stringify(cp.html.htmlAttrs)) diffs.push(`pages[${u}] htmlAttrs diff`);
      if (bp.html.bodyClass !== cp.html.bodyClass) diffs.push(`pages[${u}] bodyClass diff`);
      if (JSON.stringify(bp.html.heads) !== JSON.stringify(cp.html.heads)) diffs.push(`pages[${u}] heads diff`);
      if (bp.html.portoneBeforeFirstChunk !== cp.html.portoneBeforeFirstChunk) {
        diffs.push(`pages[${u}] portoneBeforeFirstChunk: ${bp.html.portoneBeforeFirstChunk} vs ${cp.html.portoneBeforeFirstChunk}`);
      }
    } else if (Boolean(bp.html) !== Boolean(cp.html)) {
      diffs.push(`pages[${u}] html presence mismatch`);
    }
  }
  return diffs;
}

async function main() {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const compIdx = args.indexOf('--compare');
  if (outIdx !== -1 && args[outIdx + 1]) {
    const snap = await takeSnapshot();
    const outPath = resolvePathWithGitFallback(args[outIdx + 1]);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(snap, null, 2), 'utf-8');
    const koTitle = snap.pages['/ko']?.html?.heads?.find((h) => h.startsWith('<title')) || 'none';
    console.log(`[sec5-snapshot] Snapshot saved to ${outPath}`);
    console.log(`[sec5-snapshot] /ko <title>: ${koTitle}`);
  } else if (compIdx !== -1 && args[compIdx + 1]) {
    const compPath = resolvePathWithGitFallback(args[compIdx + 1]);
    const baseline = JSON.parse(fs.readFileSync(compPath, 'utf-8'));
    const current = await takeSnapshot();
    const diffs = compare(baseline, current);
    if (diffs.length > 0) {
      console.error(`[sec5-snapshot] Comparison FAILED with ${diffs.length} differences:`);
      for (const d of diffs) console.error(` - ${d}`);
      process.exit(1);
    }
    console.log('[sec5-snapshot] Comparison OK: 차이 0/항목 (routeFiles, manifestKeys, pages fully matched)');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/sec5-snapshot.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
