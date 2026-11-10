import { Pool, PoolConfig } from 'pg';

let globalAdminPool: Pool | null = null;

export const DEFAULT_ADMIN_CONFIG: PoolConfig = {
  host: '127.0.0.1',
  port: 5432,
  user: 'cobil_admin',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
};

export function getAdminPool(): Pool {
  if (!globalAdminPool) {
    if (process.env.NODE_ENV === 'production') {
      if (!process.env.PG_OPERATOR_URL?.trim()) {
        throw new Error('PG_OPERATOR_URL 환경변수가 설정되지 않았습니다 (관리자 전용 DB 계정 필요)');
      }
      globalAdminPool = new Pool({
        connectionString: process.env.PG_OPERATOR_URL,
        max: 10,
      });
    } else if (process.env.PG_OPERATOR_URL) {
      globalAdminPool = new Pool({
        connectionString: process.env.PG_OPERATOR_URL,
        max: 10,
      });
    } else {
      globalAdminPool = new Pool(DEFAULT_ADMIN_CONFIG);
    }
  }
  return globalAdminPool;
}

export function setAdminPool(configOrPool: PoolConfig | Pool): Pool {
  if (globalAdminPool) {
    globalAdminPool.end().catch(() => {});
  }
  if (configOrPool instanceof Pool) {
    globalAdminPool = configOrPool;
  } else {
    globalAdminPool = new Pool({
      ...DEFAULT_ADMIN_CONFIG,
      ...configOrPool,
    });
  }
  return globalAdminPool;
}

export async function closeAdminPool(): Promise<void> {
  if (globalAdminPool) {
    const p = globalAdminPool;
    globalAdminPool = null;
    await p.end();
  }
}
