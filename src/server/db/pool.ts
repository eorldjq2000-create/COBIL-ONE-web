import { Pool, PoolConfig } from 'pg';

let globalPool: Pool | null = null;
const POOL_MAX = Math.min(Math.max(Number(process.env.PG_POOL_MAX) || 30, 5), 100);

export const DEFAULT_APP_CONFIG: PoolConfig = {
  host: '127.0.0.1',
  port: 5432,
  user: 'cobil_app',
  max: POOL_MAX,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
};

export function getPool(): Pool {
  if (!globalPool) {
    const connStr = process.env.PG_APP_URL || process.env.DATABASE_URL;
    if (connStr) {
      globalPool = new Pool({
        connectionString: connStr,
        max: POOL_MAX,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
    } else {
      globalPool = new Pool(DEFAULT_APP_CONFIG);
    }
  }
  return globalPool;
}

export function setPool(configOrPool: PoolConfig | Pool): Pool {
  if (globalPool) {
    globalPool.end().catch(() => {});
  }
  if (configOrPool instanceof Pool) {
    globalPool = configOrPool;
  } else {
    globalPool = new Pool({
      ...DEFAULT_APP_CONFIG,
      ...configOrPool,
    });
  }
  return globalPool;
}

export async function closePool(): Promise<void> {
  if (globalPool) {
    const p = globalPool;
    globalPool = null;
    await p.end();
  }
}
