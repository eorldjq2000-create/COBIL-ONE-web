import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

const logFile = process.env.CRAWL_EGRESS_LOG;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function record(kind, target) {
  if (!logFile) return;
  try {
    let raw = target;
    if (target && typeof target === 'object' && !(target instanceof URL)) {
      const proto = target.protocol || 'http:';
      const host = target.hostname || target.host;
      if (!host) return;
      raw = `${proto}//${host}${target.path || target.pathname || '/'}`;
    }
    const u = raw instanceof URL ? raw : new URL(String(raw));
    if (LOOPBACK.has(u.hostname)) return;
    fs.appendFileSync(logFile, JSON.stringify({ kind, host: u.hostname, path: u.pathname, at: new Date().toISOString() }) + '\n');
  } catch {
    // 내부 예외는 무시
  }
}

if (logFile) {
  const origFetch = globalThis.fetch;
  globalThis.fetch = function wrappedFetch(input, ...rest) {
    record('fetch', typeof Request !== 'undefined' && input instanceof Request ? input.url : input);
    return origFetch.call(this, input, ...rest);
  };
  for (const [mod, kind] of [[http, 'http'], [https, 'https']]) {
    for (const fn of ['request', 'get']) {
      const orig = mod[fn];
      mod[fn] = function wrappedReq(target, ...rest) {
        record(kind, target);
        return orig.call(this, target, ...rest);
      };
    }
  }
  syncBuiltinESMExports();
}
