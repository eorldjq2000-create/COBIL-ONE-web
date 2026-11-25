export interface PgConnectionConfig {
  host?: string;
  port?: string;
  user?: string;
  password?: string;
  database?: string;
  connectionString?: string;
}

const QUERY_KEYS = new Set(['application_name', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'connect_timeout']);
const IPV4_LOOPBACK_RE = /^127\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;

function normalizeHost(rawHost: string): string {
  return rawHost.trim().replace(/^\[|\]$/g, '').toLowerCase();
}

export function isLoopbackHost(host: string): boolean {
  const normalized = normalizeHost(host);
  if (!normalized || normalized === '0.0.0.0' || normalized === '::') {
    return false;
  }
  return (
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:1' ||
    normalized === '127.0.0.1' ||
    IPV4_LOOPBACK_RE.test(normalized)
  );
}

export function getAllowedRestoreHosts(extraEnv?: string): Set<string> {
  const raw = extraEnv ?? process.env.BACKUP_ALLOWED_RESTORE_HOSTS ?? '';
  const allowed = new Set<string>();
  for (const part of raw.split(',')) {
    const normalized = normalizeHost(part);
    if (!normalized || normalized === '*' || normalized === '0.0.0.0' || normalized === '::') {
      continue;
    }
    allowed.add(normalized);
  }
  return allowed;
}

export function isAllowedBackupHost(host: string, extraAllowedHostsEnv?: string): boolean {
  const normalized = normalizeHost(host);
  if (!normalized) return false;
  if (isLoopbackHost(normalized)) return true;
  return getAllowedRestoreHosts(extraAllowedHostsEnv).has(normalized);
}

export function assertAllowedBackupHost(host: string, extraAllowedHostsEnv?: string): string {
  const normalized = normalizeHost(host);
  if (!isAllowedBackupHost(normalized, extraAllowedHostsEnv)) {
    throw new Error('Database host is not in the allowed restore host list');
  }
  return normalized;
}

export function parseDatabaseUrl(value?: string): PgConnectionConfig {
  if (!value?.trim()) return {};
  try {
    const url = new URL(value.trim());
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.hash) throw new Error();
    const seen = new Set<string>();
    for (const key of url.searchParams.keys()) {
      if (!QUERY_KEYS.has(key) || seen.has(key)) throw new Error();
      seen.add(key);
    }
    url.hostname = url.hostname.toLowerCase();
    url.username ||= 'postgres';
    url.port ||= '5432';
    if (!url.pathname || url.pathname === '/') url.pathname = `/${url.username}`;
    return {
      host: normalizeHost(url.hostname),
      port: url.port || '5432',
      user: decodeURIComponent(url.username) || 'postgres',
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)) || decodeURIComponent(url.username) || 'postgres',
      connectionString: url.toString(),
    };
  } catch {
    throw new Error('Invalid database connection configuration');
  }
}

export function validateRestoreDatabaseUrl(databaseUrl: string, extraAllowedHostsEnv?: string): PgConnectionConfig {
  const parsed = parseDatabaseUrl(databaseUrl);
  if (!parsed.connectionString || !parsed.host) {
    throw new Error('Database URL is required');
  }
  assertAllowedBackupHost(parsed.host, extraAllowedHostsEnv);
  return parsed;
}

export function pgEnvironment(databaseUrl: string, options?: { extraAllowedHostsEnv?: string }): NodeJS.ProcessEnv {
  const parsed = validateRestoreDatabaseUrl(databaseUrl, options?.extraAllowedHostsEnv);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: parsed.host,
    PGPORT: parsed.port,
    PGUSER: parsed.user,
    PGPASSWORD: parsed.password || process.env.PGPASSWORD || '',
    PGDATABASE: parsed.database,
  };
  delete env.PGHOSTADDR;
  delete env.PGSERVICE;
  delete env.PGSERVICEFILE;
  const params = new URL(parsed.connectionString!).searchParams;
  const settingNames: Record<string, string> = {
    sslmode: 'PGSSLMODE',
    sslrootcert: 'PGSSLROOTCERT',
    sslcert: 'PGSSLCERT',
    sslkey: 'PGSSLKEY',
    application_name: 'PGAPPNAME',
    connect_timeout: 'PGCONNECT_TIMEOUT',
  };
  for (const [query, name] of Object.entries(settingNames)) {
    if (params.has(query)) env[name] = params.get(query)!;
  }
  env.PGCONNECT_TIMEOUT ||= '10';
  env.WSLENV = [
    ...new Set([
      ...(env.WSLENV || '').split(':').filter(Boolean),
      ...Object.keys(env).filter((name) => name.startsWith('PG')).map((name) => `${name}/u`),
    ]),
  ].join(':');
  return env;
}
