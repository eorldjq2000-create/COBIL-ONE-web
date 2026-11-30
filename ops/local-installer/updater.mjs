import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);

export function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '0.0.0').trim().replace(/^v/i, '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function isAllowedUpdateUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === 'https:') return true;
  return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
}

export async function verifyFileSha256(filePath, expectedHex) {
  if (!expectedHex || typeof expectedHex !== 'string') return false;
  const normalizedExpected = expectedHex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalizedExpected)) return false;

  const actualHex = await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
  const aBuf = Buffer.from(actualHex, 'hex');
  const bBuf = Buffer.from(normalizedExpected, 'hex');
  return aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf);
}

export async function checkForUpdate({
  currentVersion,
  licenseServerUrl = process.env.LICENSE_SERVER_URL || 'https://license.cobil.kr',
  fetchImpl = globalThis.fetch,
} = {}) {
  const manifestUrl = `${String(licenseServerUrl).replace(/\/+$/, '')}/api/v1/updates/manifest`;
  if (!isAllowedUpdateUrl(manifestUrl)) throw new Error(`Unsafe manifest URL protocol: ${manifestUrl}`);
  const res = await fetchImpl(manifestUrl, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Manifest request failed with status ${res.status}`);
  const raw = await res.json();
  const manifest = raw?.ok === true && raw.data && typeof raw.data === 'object' ? raw.data : raw;
  if (!manifest || typeof manifest.version !== 'string') throw new Error('Invalid update manifest payload');
  return { updateAvailable: compareSemver(manifest.version, currentVersion) > 0, currentVersion, latestVersion: manifest.version, manifest };
}

export async function downloadArchive(url, destPath, fetchImpl = globalThis.fetch) {
  if (!isAllowedUpdateUrl(url)) throw new Error(`Refusing insecure download URL: ${url}`);
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`Update download failed with status ${res.status}`);
  const arrayBuf = await res.arrayBuffer();
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, Buffer.from(arrayBuf));
  return destPath;
}

async function extractZip(archivePath, extractDir) {
  fs.mkdirSync(extractDir, { recursive: true });
  if (process.platform === 'win32') {
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
    ]);
    return;
  }
  await execFileAsync('unzip', ['-o', archivePath, '-d', extractDir]);
}

export function swapWithRollback(appDir, stagedNewAppDir, backupDir) {
  const hasExisting = fs.existsSync(appDir);
  if (fs.existsSync(backupDir)) fs.rmSync(backupDir, { recursive: true, force: true });
  if (hasExisting) fs.renameSync(appDir, backupDir);
  try {
    fs.renameSync(stagedNewAppDir, appDir);
  } catch (err) {
    if (hasExisting && fs.existsSync(backupDir) && !fs.existsSync(appDir)) fs.renameSync(backupDir, appDir);
    throw err;
  }
  return { appDir, backupDir: hasExisting ? backupDir : null };
}

export async function performUpdate({
  currentVersion,
  appDir,
  licenseServerUrl = process.env.LICENSE_SERVER_URL || 'https://license.cobil.kr',
  fetchImpl = globalThis.fetch,
} = {}) {
  const check = await checkForUpdate({ currentVersion, licenseServerUrl, fetchImpl });
  if (!check.updateAvailable) return { updated: false, ...check };
  const { sha256, version } = check.manifest;
  const url = check.manifest.url || check.manifest.downloadUrl;
  if (!url || !sha256) throw new Error('Update manifest missing url or sha256');

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobil-update-'));
  const archivePath = path.join(workDir, `cobil-${version}.zip`);
  const extractDir = path.join(workDir, 'extracted');
  const backupDir = `${appDir}.bak-${Date.now()}`;
  try {
    await downloadArchive(url, archivePath, fetchImpl);
    if (!(await verifyFileSha256(archivePath, sha256))) throw new Error('SHA-256 verification failed for downloaded update archive');
    await extractZip(archivePath, extractDir);
    const candidateSubdir = path.join(extractDir, 'app');
    const sourceAppDir = fs.existsSync(candidateSubdir) ? candidateSubdir : extractDir;
    const swapRes = swapWithRollback(appDir, sourceAppDir, backupDir);
    if (swapRes.backupDir && fs.existsSync(swapRes.backupDir)) fs.rmSync(swapRes.backupDir, { recursive: true, force: true });
    return { updated: true, currentVersion, latestVersion: version };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const currentVersion = args.find((a) => a.startsWith('--current='))?.split('=')[1] || '1.0.0';
  const appDir = path.resolve(args.find((a) => a.startsWith('--app-dir='))?.split('=')[1] || path.join(process.cwd(), 'app'));
  const res = args.includes('--apply') ? await performUpdate({ currentVersion, appDir }) : await checkForUpdate({ currentVersion });
  console.log(JSON.stringify(res, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[COBIL-ONE] Updater error:', err.message);
    process.exit(1);
  });
}
