import { spawn, spawnSync } from 'node:child_process';

export interface PgConnectionConfig {
  host?: string;
  port?: number | string;
  user?: string;
  password?: string;
  database?: string;
  connectionString?: string;
}

export function parseDatabaseUrl(urlStr?: string): PgConnectionConfig {
  if (!urlStr?.trim()) return {};
  try {
    const parsed = new URL(urlStr);
    return {
      host: parsed.hostname || undefined,
      port: parsed.port || undefined,
      user: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : undefined,
      connectionString: urlStr,
    };
  } catch {
    return { connectionString: urlStr };
  }
}

interface CommandSpec {
  command: string;
  args: string[];
}

let hasNativePgDump: boolean | null = null;
let hasNativePgRestore: boolean | null = null;

function canExecute(bin: string): boolean {
  try {
    const res = spawnSync(bin, ['--version'], { stdio: 'ignore' });
    return !res.error && res.status === 0;
  } catch {
    return false;
  }
}

function resolveCommand(binName: 'pg_dump' | 'pg_restore', envOverride?: string): CommandSpec {
  if (envOverride?.trim()) {
    const parts = envOverride.trim().split(/\s+/);
    return { command: parts[0], args: parts.slice(1) };
  }

  if (process.platform === 'win32') {
    if (binName === 'pg_dump') {
      if (hasNativePgDump === null) hasNativePgDump = canExecute('pg_dump');
      if (!hasNativePgDump) return { command: 'wsl', args: ['pg_dump'] };
    } else {
      if (hasNativePgRestore === null) hasNativePgRestore = canExecute('pg_restore');
      if (!hasNativePgRestore) return { command: 'wsl', args: ['pg_restore'] };
    }
  }

  return { command: binName, args: [] };
}

export async function runPgDump(options: {
  databaseUrl?: string;
  pgDumpPath?: string;
}): Promise<Uint8Array> {
  const parsed = parseDatabaseUrl(options.databaseUrl || process.env.DATABASE_URL);
  const spec = resolveCommand('pg_dump', options.pgDumpPath || process.env.PG_DUMP_PATH);

  const args: string[] = ['-Fc', '--no-owner', '--no-privileges'];
  if (parsed.host) args.push('-h', parsed.host);
  if (parsed.port) args.push('-p', String(parsed.port));
  if (parsed.user) args.push('-U', parsed.user);
  if (parsed.database) args.push('-d', parsed.database);

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (parsed.password) env.PGPASSWORD = parsed.password;

  return new Promise<Uint8Array>((resolve, reject) => {
    const fullArgs = [...spec.args, ...args];
    const child = spawn(spec.command, fullArgs, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on('data', (c) => stdoutChunks.push(Buffer.from(c)));
    child.stderr.on('data', (c) => stderrChunks.push(Buffer.from(c)));

    child.on('error', (err) => {
      reject(new Error(`Failed to start pg_dump (${spec.command}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code !== 0) {
        const stderr = Buffer.concat(stderrChunks).toString('utf8');
        return reject(new Error(`pg_dump exited with code ${code}: ${stderr}`));
      }
      resolve(Buffer.concat(stdoutChunks));
    });
  });
}

export async function runPgRestore(
  dumpBuffer: Uint8Array,
  options: {
    targetDatabaseUrl: string;
    pgRestorePath?: string;
  }
): Promise<void> {
  const parsed = parseDatabaseUrl(options.targetDatabaseUrl);
  const spec = resolveCommand('pg_restore', options.pgRestorePath || process.env.PG_RESTORE_PATH);

  const args: string[] = ['--clean', '--if-exists', '--no-owner', '--no-privileges'];
  if (parsed.host) args.push('-h', parsed.host);
  if (parsed.port) args.push('-p', String(parsed.port));
  if (parsed.user) args.push('-U', parsed.user);
  if (parsed.database) args.push('-d', parsed.database);

  const env: NodeJS.ProcessEnv = { ...process.env };
  if (parsed.password) env.PGPASSWORD = parsed.password;

  return new Promise<void>((resolve, reject) => {
    const fullArgs = [...spec.args, ...args];
    const child = spawn(spec.command, fullArgs, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stderrChunks: Buffer[] = [];
    child.stderr.on('data', (c) => stderrChunks.push(Buffer.from(c)));

    child.on('error', (err) => {
      reject(new Error(`Failed to start pg_restore (${spec.command}): ${err.message}`));
    });

    child.on('close', (code) => {
      if (code !== 0 && code !== 1) {
        const stderr = Buffer.concat(stderrChunks).toString('utf8');
        return reject(new Error(`pg_restore exited with code ${code}: ${stderr}`));
      }
      resolve();
    });

    child.stdin.write(Buffer.from(dumpBuffer));
    child.stdin.end();
  });
}
