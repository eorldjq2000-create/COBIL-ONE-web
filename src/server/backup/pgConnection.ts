export interface PgConnectionConfig {
  host?: string;
  port?: string;
  user?: string;
  password?: string;
  database?: string;
  connectionString?: string;
}

const QUERY_KEYS = new Set(['application_name', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'connect_timeout']);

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
      host: url.hostname.replace(/^\[|\]$/g, '').toLowerCase(), port: url.port || '5432',
      user: decodeURIComponent(url.username) || 'postgres', password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)) || decodeURIComponent(url.username) || 'postgres',
      connectionString: url.toString(),
    };
  } catch { throw new Error('Invalid database connection configuration'); }
}

export function pgEnvironment(databaseUrl: string): NodeJS.ProcessEnv {
  const parsed = parseDatabaseUrl(databaseUrl);
  if (!parsed.connectionString) throw new Error('Database URL is required');
  const env: NodeJS.ProcessEnv = { ...process.env, PGHOST: parsed.host, PGPORT: parsed.port, PGUSER: parsed.user,
    PGPASSWORD: parsed.password || process.env.PGPASSWORD || '', PGDATABASE: parsed.database };
  delete env.PGHOSTADDR;
  delete env.PGSERVICE;
  delete env.PGSERVICEFILE;
  const params = new URL(parsed.connectionString).searchParams;
  const settingNames: Record<string, string> = { sslmode: 'PGSSLMODE', sslrootcert: 'PGSSLROOTCERT',
    sslcert: 'PGSSLCERT', sslkey: 'PGSSLKEY', application_name: 'PGAPPNAME', connect_timeout: 'PGCONNECT_TIMEOUT' };
  for (const [query, name] of Object.entries(settingNames)) {
    if (params.has(query)) env[name] = params.get(query)!;
  }
  env.PGCONNECT_TIMEOUT ||= '10';
  env.WSLENV = [...new Set([...(env.WSLENV || '').split(':').filter(Boolean),
    ...Object.keys(env).filter((name) => name.startsWith('PG')).map((name) => `${name}/u`)])].join(':');
  return env;
}
