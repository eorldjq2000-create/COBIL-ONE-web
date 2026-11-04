import process from 'node:process';
import { withNextStart } from '../../../scripts/sec5-server.mjs';

async function runE2eTests(baseUrl) {
  console.log(`[driverNonce.e2e] Running against ${baseUrl}...`);

  // 1. GET /driver
  const res1 = await fetch(`${baseUrl}/driver`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });
  if (res1.status !== 200) {
    throw new Error(`Expected /driver status 200, got ${res1.status}`);
  }

  const csp1 = res1.headers.get('content-security-policy') || '';
  const nonceMatch1 = csp1.match(/script-src[^;]*'nonce-([^']+)'/);
  if (!nonceMatch1) {
    throw new Error(`Failed to extract nonce from CSP header: ${csp1}`);
  }
  const nonce1 = nonceMatch1[1];

  const html1 = await res1.text();

  // Check all script tags have nonce="X"
  const scriptRegex = /<script\b([^>]*)>/gi;
  let match;
  let scriptCount = 0;
  while ((match = scriptRegex.exec(html1)) !== null) {
    scriptCount++;
    const attrs = match[1];
    const nonceAttr = attrs.match(/\bnonce=["']([^"']*)["']/i);
    if (!nonceAttr || nonceAttr[1] !== nonce1) {
      throw new Error(`Script tag missing or mismatched nonce="${nonce1}": <script${attrs}>`);
    }
  }
  console.log(`[driverNonce.e2e] Verified: All ${scriptCount} <script> tags have nonce="${nonce1}"`);

  if (html1.includes('cdn.portone.io')) {
    throw new Error('Found cdn.portone.io in /driver HTML');
  }
  if (html1.includes('googletagmanager')) {
    throw new Error('Found googletagmanager in /driver HTML');
  }

  const refPolicy = res1.headers.get('referrer-policy');
  if (refPolicy !== 'no-referrer') {
    throw new Error(`REFERRER_POLICY_MISMATCH: Expected 'no-referrer', got '${refPolicy}'`);
  }

  const cacheControl = res1.headers.get('cache-control') || '';
  if (!cacheControl.includes('no-store')) {
    throw new Error(`Expected cache-control to include 'no-store', got '${cacheControl}'`);
  }

  const robotsTag = res1.headers.get('x-robots-tag') || '';
  if (!robotsTag.includes('noindex')) {
    throw new Error(`Expected x-robots-tag to include 'noindex', got '${robotsTag}'`);
  }

  const scriptSrcPart = (csp1.split(';').find((d) => d.trim().startsWith('script-src')) || '');
  if (scriptSrcPart.includes('unsafe-inline')) {
    throw new Error(`script-src must not contain 'unsafe-inline': ${scriptSrcPart}`);
  }

  // 2. Second request to /driver should generate different nonce
  const res2 = await fetch(`${baseUrl}/driver`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });
  const csp2 = res2.headers.get('content-security-policy') || '';
  const nonceMatch2 = csp2.match(/script-src[^;]*'nonce-([^']+)'/);
  if (!nonceMatch2) throw new Error('Failed to extract nonce from second request');
  const nonce2 = nonceMatch2[1];
  if (nonce1 === nonce2) {
    throw new Error(`Expected nonces to differ between requests, but got identical: ${nonce1}`);
  }

  // 3. GET /driver/없는경로 -> 404
  const resNotFound = await fetch(`${baseUrl}/driver/${encodeURIComponent('없는경로')}`);
  if (resNotFound.status !== 404) {
    throw new Error(`Expected /driver/없는경로 status 404, got ${resNotFound.status}`);
  }

  // 4. GET /ko must NOT have enforced Content-Security-Policy (only Report-Only allowed)
  const resKo = await fetch(`${baseUrl}/ko`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
  });
  const koCsp = resKo.headers.get('content-security-policy');
  if (koCsp) {
    throw new Error(`Expected /ko to not have enforced Content-Security-Policy header, got: ${koCsp}`);
  }

  console.log('[driverNonce.e2e] All checks PASSED successfully.');
}

async function main() {
  await withNextStart(runE2eTests);
}

main().catch((err) => {
  console.error('[driverNonce.e2e] FAILED:', err.message);
  process.exit(1);
});
