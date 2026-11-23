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

// 운영 관리자 앱은 cobil_operator 로만 접속한다. Supabase 풀러는 계정 뒤에 '.<프로젝트 ref>' 를 붙인다.
const OPERATOR_DB_USER = /^cobil_operator(\.[a-z0-9]+)?$/;

function operatorDbUser(url: string): string {
  try {
    return decodeURIComponent(new URL(url).username);
  } catch {
    return '';
  }
}

export function getAdminPool(): Pool {
  if (!globalAdminPool) {
    if (process.env.NODE_ENV === 'production') {
      if (!process.env.PG_OPERATOR_URL?.trim()) {
        throw new Error('PG_OPERATOR_URL 환경변수가 설정되지 않았습니다 (관리자 전용 DB 계정 필요)');
      }
      if (!OPERATOR_DB_USER.test(operatorDbUser(process.env.PG_OPERATOR_URL.trim()))) {
        throw new Error('PG_OPERATOR_URL 은 관리자 앱 전용 계정(cobil_operator)이어야 합니다');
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
