import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { selectPrimaryLanIp, ensureLocalEnvFile } from '../launcher.mjs';
import {
  compareSemver,
  verifyFileSha256,
  checkForUpdate,
  isAllowedUpdateUrl,
  swapWithRollback,
} from '../updater.mjs';

test('selectPrimaryLanIp prefers private LAN IPv4 over loopback, link-local, and IPv6', () => {
  const interfaces = {
    Loopback: [
      { address: '127.0.0.1', family: 'IPv4', internal: true },
      { address: '::1', family: 'IPv6', internal: true },
    ],
    'vEthernet (WSL)': [{ address: '169.254.12.34', family: 'IPv4', internal: false }],
    WiFi: [
      { address: 'fe80::1ff:fe23:4567:890a', family: 'IPv6', internal: false },
      { address: '192.168.0.45', family: 'IPv4', internal: false },
    ],
  };

  assert.equal(selectPrimaryLanIp(interfaces), '192.168.0.45');
  assert.equal(selectPrimaryLanIp({ eth0: [{ address: '10.20.30.40', family: 'IPv4', internal: false }] }), '10.20.30.40');
  assert.equal(selectPrimaryLanIp({
    eth0: [{ address: '172.16.5.9', family: 'IPv4', internal: false }],
    eth1: [{ address: '172.32.0.1', family: 'IPv4', internal: false }],
  }), '172.16.5.9');
  assert.equal(selectPrimaryLanIp({ lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }] }), '127.0.0.1');
});

test('ensureLocalEnvFile generates unique 64-hex secrets and preserves existing values on rerun', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-env-test-'));
  try {
    const templatePath = path.join(tmpDir, '.env.local-template');
    const targetPath = path.join(tmpDir, '.env.local');
    const template = [
      'COBIL_LOCAL_MODE=true',
      'DATABASE_URL=postgres://cobil_app:__AUTO_PG_PASS__@127.0.0.1:5432/cobil_one',
      'LOCAL_SESSION_SECRET=__AUTO_64HEX__',
      'VAT_ENCRYPTION_SECRET=__AUTO_64HEX__',
      'CARRIER_ENCRYPTION_SECRET=__AUTO_64HEX__',
      'LICENSE_SERVER_URL=https://license.cobil.kr',
    ].join('\n');
    fs.writeFileSync(templatePath, template, 'utf8');

    const first = ensureLocalEnvFile(templatePath, targetPath);
    assert.equal(first.created, true);

    const content1 = fs.readFileSync(targetPath, 'utf8');
    assert.equal(content1.includes('__AUTO_64HEX__'), false);
    assert.equal(content1.includes('__AUTO_PG_PASS__'), false);

    const parseMap = (raw) => Object.fromEntries(
      raw.split(/\r?\n/).filter((l) => l && !l.startsWith('#') && l.includes('=')).map((l) => {
        const idx = l.indexOf('=');
        return [l.slice(0, idx), l.slice(idx + 1)];
      }),
    );
    const map1 = parseMap(content1);
    assert.match(map1.LOCAL_SESSION_SECRET, /^[0-9a-f]{64}$/);
    assert.match(map1.VAT_ENCRYPTION_SECRET, /^[0-9a-f]{64}$/);
    assert.match(map1.CARRIER_ENCRYPTION_SECRET, /^[0-9a-f]{64}$/);
    assert.notEqual(map1.LOCAL_SESSION_SECRET, map1.VAT_ENCRYPTION_SECRET);
    assert.notEqual(map1.VAT_ENCRYPTION_SECRET, map1.CARRIER_ENCRYPTION_SECRET);
    assert.match(map1.DATABASE_URL, /^postgres:\/\/cobil_app:[0-9a-f]{32,}@127\.0\.0\.1:5432\/cobil_one$/);

    fs.writeFileSync(targetPath, content1.replace('LICENSE_SERVER_URL=https://license.cobil.kr', 'LICENSE_SERVER_URL=https://custom.local.example'), 'utf8');
    fs.writeFileSync(templatePath, `${template}\nNEW_SETTING=default_val\n`, 'utf8');
    const second = ensureLocalEnvFile(templatePath, targetPath);
    assert.equal(second.created, false);

    const map2 = parseMap(fs.readFileSync(targetPath, 'utf8'));
    assert.equal(map2.LOCAL_SESSION_SECRET, map1.LOCAL_SESSION_SECRET);
    assert.equal(map2.LICENSE_SERVER_URL, 'https://custom.local.example');
    assert.equal(map2.NEW_SETTING, 'default_val');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('compareSemver orders numeric segments properly', () => {
  assert.equal(compareSemver('1.1.0', '1.0.0'), 1);
  assert.equal(compareSemver('1.0.10', '1.0.2'), 1);
  assert.equal(compareSemver('1.0.2', '1.0.10'), -1);
  assert.equal(compareSemver('1.2.3', '1.2.3'), 0);
  assert.equal(compareSemver('v2.0.0', '1.9.9'), 1);
});

test('verifyFileSha256 validates authentic file and rejects tampered bytes', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-sha-test-'));
  try {
    const filePath = path.join(tmpDir, 'bundle.zip');
    const originalBytes = Buffer.from('cobil-one-release-payload-v1.1.0', 'utf8');
    fs.writeFileSync(filePath, originalBytes);
    const expectedSha = crypto.createHash('sha256').update(originalBytes).digest('hex');
    assert.equal(await verifyFileSha256(filePath, expectedSha), true);
    assert.equal(await verifyFileSha256(filePath, expectedSha.toUpperCase()), true);
    fs.writeFileSync(filePath, Buffer.from('tampered-payload', 'utf8'));
    assert.equal(await verifyFileSha256(filePath, expectedSha), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('checkForUpdate, isAllowedUpdateUrl, and swapWithRollback enforce update safety', async () => {
  const mockFetchNewer = async (url) => {
    assert.equal(url, 'https://license.cobil.kr/api/v1/updates/manifest');
    return {
      ok: true,
      status: 200,
      async json() {
        return { version: '1.1.0', url: 'https://license.cobil.kr/downloads/cobil-1.1.0.zip', sha256: 'a'.repeat(64) };
      },
    };
  };
  const resUp = await checkForUpdate({ currentVersion: '1.0.0', licenseServerUrl: 'https://license.cobil.kr/', fetchImpl: mockFetchNewer });
  assert.equal(resUp.updateAvailable, true);
  assert.equal(resUp.latestVersion, '1.1.0');
  const resSame = await checkForUpdate({ currentVersion: '1.1.0', licenseServerUrl: 'https://license.cobil.kr', fetchImpl: mockFetchNewer });
  assert.equal(resSame.updateAvailable, false);

  assert.equal(isAllowedUpdateUrl('https://license.cobil.kr/app.zip'), true);
  assert.equal(isAllowedUpdateUrl('http://127.0.0.1:4000/app.zip'), true);
  assert.equal(isAllowedUpdateUrl('http://evil.example.com/app.zip'), false);
  assert.equal(isAllowedUpdateUrl('file:///C:/temp/app.zip'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-swap-test-'));
  try {
    const appDir = path.join(tmpDir, 'app');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'marker.txt'), 'original-v1.0.0', 'utf8');
    assert.throws(() => swapWithRollback(appDir, path.join(tmpDir, 'does-not-exist'), path.join(tmpDir, 'app.bak')));
    assert.equal(fs.readFileSync(path.join(appDir, 'marker.txt'), 'utf8'), 'original-v1.0.0');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
