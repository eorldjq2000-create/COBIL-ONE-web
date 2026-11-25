import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { Readable } from 'node:stream';
import { checkForUpdate, manifestSigningPayload, verifyInstallerSha256, verifyReleaseManifest } from '../licenseUpdates';

const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const SHA = 'a'.repeat(64);

function signed(over: Record<string, string> = {}) {
  const m = {
    version: '1.2.0', channel: 'stable', sha256: SHA, downloadUrl: 'https://dl.cobil.kr/cobilone-1.2.0.exe',
    releaseNotes: '', publishedAt: '2026-11-26T00:00:00.000Z', ...over,
  };
  return { ...m, signature: sign(null, Buffer.from(manifestSigningPayload(m)), keys.privateKey).toString('base64url') };
}

const manifestFetch = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe('C-LIC1 signed update manifest', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => {
    process.env = { ...savedEnv, LICENSE_RELEASE_PUBLIC_KEY_PEM: keys.publicKey, LICENSE_SERVER_URL: 'http://license.invalid' };
  });
  afterEach(() => { process.env = savedEnv; });

  it('accepts a manifest signed with the release key and rejects tampering', () => {
    expect(manifestSigningPayload({ version: '1.2.0', channel: 'stable', sha256: 'AB'.repeat(32), downloadUrl: 'https://x/a.exe' }))
      .toBe(`cobil-manifest-v1\n1.2.0\nstable\n${'ab'.repeat(32)}\nhttps://x/a.exe`);
    expect(verifyReleaseManifest(signed(), 'stable').version).toBe('1.2.0');
    const bad = { code: 'UPDATE_MANIFEST_INVALID' };
    expect(() => verifyReleaseManifest({ ...signed(), version: '9.9.9' }, 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed(), 'beta')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest({ ...signed(), signature: null }, 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed({ downloadUrl: 'http://dl.cobil.kr/a.exe' }), 'stable')).toThrow(expect.objectContaining(bad));
    expect(() => verifyReleaseManifest(signed({ sha256: 'zz' }), 'stable')).toThrow(expect.objectContaining(bad));
    delete process.env.LICENSE_RELEASE_PUBLIC_KEY_PEM;
    expect(() => verifyReleaseManifest(signed(), 'stable')).toThrow(expect.objectContaining({ code: 'UPDATE_KEY_MISSING', statusCode: 503 }));
  });

  it('reports an update only for a newer signed version', async () => {
    let asked = '';
    const fetchImpl = async (input: RequestInfo | URL) => {
      asked = String(input);
      return new Response(JSON.stringify({ ok: true, data: signed() }), { status: 200 });
    };
    const newer = await checkForUpdate({ currentVersion: '1.1.9', channel: 'stable', fetchImpl });
    expect(asked).toBe('http://license.invalid/api/v1/updates/manifest?channel=stable');
    expect(newer.updateAvailable).toBe(true);
    expect(newer.manifest?.version).toBe('1.2.0');
    expect((await checkForUpdate({ currentVersion: '1.2.0', channel: 'stable', fetchImpl })).updateAvailable).toBe(false);
    expect((await checkForUpdate({ currentVersion: '1.10.0', channel: 'stable', fetchImpl })).updateAvailable).toBe(false);
    const none = await checkForUpdate({ currentVersion: '1.0.0', channel: 'stable', fetchImpl: manifestFetch(404, { ok: false }) });
    expect(none.updateAvailable).toBe(false);
    await expect(checkForUpdate({ currentVersion: '1.0.0', channel: 'stable', fetchImpl: manifestFetch(500, { ok: false }) }))
      .rejects.toMatchObject({ code: 'UPDATE_CHECK_FAILED' });
  });

  it('checks the installer sha256 before install', async () => {
    const bytes = Buffer.from('cobilone-installer-bytes');
    const hex = createHash('sha256').update(bytes).digest('hex');
    expect(await verifyInstallerSha256(Readable.from([bytes]), hex)).toBe(true);
    expect(await verifyInstallerSha256(Readable.from([bytes]), SHA)).toBe(false);
    expect(await verifyInstallerSha256(Readable.from([bytes]), 'not-hex')).toBe(false);
  });
});
