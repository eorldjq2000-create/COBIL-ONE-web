import { Pool, PoolConfig } from 'pg';

let globalPool: Pool | null = null;

export const DEFAULT_APP_CONFIG: PoolConfig = {
  host: '127.0.0.1',
  port: 5432,
  user: 'cobil_app',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
};

export function getPool(): Pool {
  if (!globalPool) {
    if (process.env.PG_APP_URL) {
      globalPool = new Pool({
        connectionString: process.env.PG_APP_URL,
        max: 10,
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
