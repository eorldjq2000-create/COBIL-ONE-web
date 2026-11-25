import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { LicenseClientError } from './licenseClient';

export type ReleaseChannel = 'stable' | 'beta';
export interface ReleaseManifest {
  version: string; channel: ReleaseChannel; sha256: string; downloadUrl: string;
  releaseNotes: string; publishedAt: string; signature: string;
}
export interface UpdateCheckResult { updateAvailable: boolean; currentVersion: string; manifest?: ReleaseManifest }

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const SHA256_HEX = /^[0-9a-f]{64}$/i;
const SIGNATURE = /^[A-Za-z0-9_-]{86}$/;

function invalidManifest(): never {
  throw new LicenseClientError('UPDATE_MANIFEST_INVALID', 502, '업데이트 정보의 서명을 확인할 수 없습니다');
}

export function manifestSigningPayload(m: { version: string; channel: string; sha256: string; downloadUrl: string }): string {
  return ['cobil-manifest-v1', m.version, m.channel, m.sha256.toLowerCase(), m.downloadUrl].join('\n');
}

function compareSemver(a: string, b: string): number {
  const pa = SEMVER.exec(a) ?? [];
  const pb = SEMVER.exec(b) ?? [];
  for (let i = 1; i <= 3; i += 1) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d !== 0) return d;
  }
  return 0;
}

export function verifyReleaseManifest(raw: unknown, expectedChannel: ReleaseChannel): ReleaseManifest {
  const pem = process.env.LICENSE_RELEASE_PUBLIC_KEY_PEM?.replace(/\\n/g, '\n');
  if (!pem) throw new LicenseClientError('UPDATE_KEY_MISSING', 503, '업데이트 서명 공개키가 설정되지 않았습니다');
  const m = (raw ?? {}) as Record<string, unknown>;
  const { version, sha256, downloadUrl, signature } = m;
  if (typeof version !== 'string' || !SEMVER.test(version) || m.channel !== expectedChannel) invalidManifest();
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) invalidManifest();
  if (typeof signature !== 'string' || !SIGNATURE.test(signature)) invalidManifest();
  if (typeof downloadUrl !== 'string' || !downloadUrl.startsWith('https://')) invalidManifest();
  let ok = false;
  try {
    const payload = manifestSigningPayload({ version, channel: expectedChannel, sha256, downloadUrl });
    ok = verify(null, Buffer.from(payload), createPublicKey(pem), Buffer.from(signature, 'base64url'));
  } catch {
    ok = false;
  }
  if (!ok) invalidManifest();
  return {
    version, channel: expectedChannel, sha256: sha256.toLowerCase(), downloadUrl,
    releaseNotes: String(m.releaseNotes ?? ''), publishedAt: String(m.publishedAt ?? ''), signature,
  };
}

export async function checkForUpdate(params: {
  currentVersion: string; channel: ReleaseChannel; fetchImpl?: typeof fetch;
}): Promise<UpdateCheckResult> {
  const { currentVersion, channel } = params;
  if (!SEMVER.test(currentVersion)) throw new LicenseClientError('UPDATE_VERSION_INVALID', 500, '현재 프로그램 버전을 확인할 수 없습니다');
  const serverUrl = process.env.LICENSE_SERVER_URL?.replace(/\/+$/, '');
  if (!serverUrl) throw new LicenseClientError('LICENSE_SERVER_UNAVAILABLE', 503, '라이선스 서버 주소가 설정되지 않았습니다');
  let res: Response;
  try {
    res = await (params.fetchImpl ?? fetch)(`${serverUrl}/api/v1/updates/manifest?channel=${channel}`, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw new LicenseClientError('UPDATE_CHECK_FAILED', 503, '업데이트 서버에 연결할 수 없습니다');
  }
  if (res.status === 404) return { updateAvailable: false, currentVersion };
  const json = (await res.json().catch(() => null)) as { ok?: boolean; data?: unknown } | null;
  if (!res.ok || !json?.ok) throw new LicenseClientError('UPDATE_CHECK_FAILED', 502, '업데이트 정보를 받을 수 없습니다');
  const manifest = verifyReleaseManifest(json.data, channel);
  return { updateAvailable: compareSemver(manifest.version, currentVersion) > 0, currentVersion, manifest };
}

export async function verifyInstallerSha256(data: AsyncIterable<Uint8Array>, expectedHex: string): Promise<boolean> {
  if (!SHA256_HEX.test(expectedHex)) return false;
  const hash = createHash('sha256');
  for await (const chunk of data) hash.update(chunk);
  return timingSafeEqual(hash.digest(), Buffer.from(expectedHex, 'hex'));
}
