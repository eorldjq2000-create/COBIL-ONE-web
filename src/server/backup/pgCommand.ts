import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pgEnvironment, parseDatabaseUrl } from './pgConnection';
import { withDbClient } from './auditLog';
import { BACKUP_EXTENSIONS, BACKUP_SCHEMAS, assertEmptyDatabase, isSandboxName } from './databaseSafety';
export { parseDatabaseUrl } from './pgConnection';
export type { PgConnectionConfig } from './pgConnection';

function commandSpec(binary: string, override?: string) {
  if (override?.trim()) {
    if (/\.exe$/i.test(override.trim())) return { command: override.trim(), args: [] as string[] };
    const [command, ...args] = override.trim().split(/\s+/);
    return { command, args };
  }
  if (process.platform === 'win32' && spawnSync(binary, ['--version'], { stdio: 'ignore' }).status !== 0) {
    return { command: 'wsl', args: [binary] };
  }
  return { command: binary, args: [] as string[] };
}

async function execute<T>(binary: string, override: string | undefined, databaseUrl: string,
  args: string[], consume: (child: ChildProcessWithoutNullStreams) => Promise<T>): Promise<T> {
  const spec = commandSpec(binary, override);
  const child = spawn(/*turbopackIgnore: true*/ spec.command, [...spec.args, ...args], {
    env: pgEnvironment(databaseUrl), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  // stderr may contain row data and credentials; drain without retaining or logging it.
  child.stderr.resume();
  const exited = new Promise<void>((resolve, reject) => {
    child.once('error', () => reject(new Error(`Failed to start ${binary}`)));
    child.once('close', (code) => code === 0 ? resolve() : reject(new Error(`${binary} exited with code ${code}`)));
  });
  const work = consume(child);
  try {
    const [result] = await Promise.all([work, exited]);
    return result;
  } catch (error) {
    child.kill();
    child.stdin.destroy();
    child.stdout.destroy();
    await Promise.allSettled([work, exited]);
    throw error;
  }
}

export async function runPgDump<T>(options: {
  databaseUrl: string; pgDumpPath?: string; snapshot: string;
  consume: (stream: Readable) => Promise<T>;
}): Promise<T> {
  if (!/^[a-f\d-]+$/i.test(options.snapshot)) throw new Error('Invalid dump snapshot');
  // pg_dump --extension 은 원본에 없는 이름이면 실패한다. 원본에 있는 백업 대상 확장만 넘긴다.
  const extensions = await withDbClient(options.databaseUrl, async (client) => (await client.query(
    'SELECT extname FROM pg_extension WHERE extname = ANY($1::text[]) ORDER BY extname',
    [[...BACKUP_EXTENSIONS]])).rows.map((row) => row.extname as string));
  return execute('pg_dump', options.pgDumpPath || process.env.PG_DUMP_PATH, options.databaseUrl,
    ['-Fc', '--no-owner', '--no-privileges', ...BACKUP_SCHEMAS.map((schema) => `--schema=${schema}`),
      ...extensions.map((extension) => `--extension=${extension}`), `--snapshot=${options.snapshot}`], async (child) => {
      child.stdin.end();
      return options.consume(child.stdout);
    });
}

export async function runPgRestore(dump: Readable | Uint8Array, options: {
  targetDatabaseUrl: string; pgRestorePath?: string;
}): Promise<void> {
  const parsed = parseDatabaseUrl(options.targetDatabaseUrl);
  if (!isSandboxName(parsed.database || '')) throw new Error('Restore requires a generated sandbox database');
  await withDbClient(options.targetDatabaseUrl, assertEmptyDatabase);
  await execute('pg_restore', options.pgRestorePath || process.env.PG_RESTORE_PATH, options.targetDatabaseUrl,
    ['--dbname', parsed.database!, '--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges'], async (child) => {
      child.stdout.resume();
      await pipeline(dump instanceof Readable ? dump : Readable.from([dump]), child.stdin);
    });
}
