import dns from 'node:dns';
import net from 'node:net';

export type UrlValidationResult =
  | { ok: true; url: string }
  | {
      ok: false;
      code:
        | 'URL_INVALID' | 'URL_NOT_HTTPS' | 'URL_PORT' | 'URL_CREDENTIALS'
        | 'URL_IP_LITERAL' | 'URL_HOST_BLOCKED' | 'URL_TOO_LONG';
    };

const ipv4BlockList = new net.BlockList();
[
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
].forEach(([ip, prefix]) => ipv4BlockList.addSubnet(ip as string, prefix as number, 'ipv4'));

const ipv6AllowList = new net.BlockList();
ipv6AllowList.addSubnet('2000::', 3, 'ipv6');

const ipv6BlockList = new net.BlockList();
[
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16],
].forEach(([ip, prefix]) => ipv6BlockList.addSubnet(ip as string, prefix as number, 'ipv6'));

function isOurServiceHost(host: string): boolean {
  for (const site of [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_URL]) {
    if (!site) continue;
    try {
      const u = new URL(site.includes('://') ? site : `https://${site}`);
      const h = u.hostname.toLowerCase().replace(/\.+$/, '');
      if (h && host === h) return true;
    } catch {
      const trimmed = site.toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/\.+$/, '');
      if (trimmed && host === trimmed) return true;
    }
  }
  return false;
}

export function validateWebhookUrl(raw: string): UrlValidationResult {
  if (typeof raw !== 'string' || raw.length === 0) return { ok: false, code: 'URL_INVALID' };
  if (raw.length > 2048) return { ok: false, code: 'URL_TOO_LONG' };

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, code: 'URL_INVALID' };
  }

  if (parsed.protocol !== 'https:') return { ok: false, code: 'URL_NOT_HTTPS' };
  if (parsed.username !== '' || parsed.password !== '') return { ok: false, code: 'URL_CREDENTIALS' };
  if (parsed.port !== '' && parsed.port !== '443') return { ok: false, code: 'URL_PORT' };
  if (parsed.hash !== '' || raw.includes('#')) return { ok: false, code: 'URL_INVALID' };

  const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const strippedHost = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;

  if (rawHost.startsWith('[') || net.isIP(strippedHost) !== 0) return { ok: false, code: 'URL_IP_LITERAL' };
  if (!rawHost.includes('.')) return { ok: false, code: 'URL_HOST_BLOCKED' };
  if (
    rawHost === 'localhost' || rawHost.endsWith('.localhost') || rawHost.endsWith('.local') ||
    rawHost.endsWith('.internal') || rawHost.endsWith('.home.arpa') ||
    rawHost === 'metadata.google.internal' || isOurServiceHost(rawHost)
  ) {
    return { ok: false, code: 'URL_HOST_BLOCKED' };
  }
  return { ok: true, url: parsed.toString() };
}

export function isPublicAddress(addr: string): boolean {
  const version = net.isIP(addr);
  if (version === 4) return !ipv4BlockList.check(addr, 'ipv4');
  if (version === 6) {
    if (addr.toLowerCase().startsWith('::ffff:')) return false;
    return ipv6AllowList.check(addr, 'ipv6') && !ipv6BlockList.check(addr, 'ipv6');
  }
  return false;
}

export async function resolvePublicAddresses(
  host: string
): Promise<{ ok: true; addresses: string[] } | { ok: false; code: 'DNS_FAIL' | 'SSRF_BLOCKED' }> {
  try {
    const results = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!results || results.length === 0) return { ok: false, code: 'DNS_FAIL' };
    for (const r of results) {
      if (!isPublicAddress(r.address)) return { ok: false, code: 'SSRF_BLOCKED' };
    }
    return { ok: true, addresses: results.map((r) => r.address) };
  } catch {
    return { ok: false, code: 'DNS_FAIL' };
  }
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address?: any, family?: any) => void;

export function safeLookup(
  hostname: string,
  optionsOrCallback: dns.LookupOptions | LookupCallback,
  maybeCallback?: LookupCallback
): void {
  const cb: LookupCallback = typeof optionsOrCallback === 'function' ? optionsOrCallback : (maybeCallback as LookupCallback);
  const opts: dns.LookupOptions = typeof optionsOrCallback === 'function' ? {} : (optionsOrCallback ?? {});

  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return cb(err);
    const list = Array.isArray(addresses) ? addresses : addresses ? [addresses] : [];
    if (list.length === 0) {
      const notFoundErr = new Error(`getaddrinfo ENOTFOUND ${hostname}`) as NodeJS.ErrnoException;
      notFoundErr.code = 'ENOTFOUND';
      return cb(notFoundErr);
    }
    for (const item of list) {
      const addr = typeof item === 'string' ? item : item.address;
      if (!isPublicAddress(addr)) {
        const blockedErr = new Error('SSRF blocked') as NodeJS.ErrnoException;
        blockedErr.code = 'SSRF_BLOCKED';
        return cb(blockedErr);
      }
    }
    let filtered = list;
    if (opts.family === 4 || opts.family === 6) {
      filtered = list.filter((item) => (typeof item === 'string' ? net.isIP(item) : item.family) === opts.family);
      if (filtered.length === 0) {
        const notFoundErr = new Error(`getaddrinfo ENOTFOUND ${hostname}`) as NodeJS.ErrnoException;
        notFoundErr.code = 'ENOTFOUND';
        return cb(notFoundErr);
      }
    }
    if (opts.all) {
      const formatted = filtered.map((item) =>
        typeof item === 'string' ? { address: item, family: net.isIP(item) } : item
      );
      return cb(null, formatted);
    }
    const first = filtered[0];
    const firstAddr = typeof first === 'string' ? first : first.address;
    const firstFam = typeof first === 'string' ? net.isIP(firstAddr) : first.family;
    return cb(null, firstAddr, firstFam);
  });
}
