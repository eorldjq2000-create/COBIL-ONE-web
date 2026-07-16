import { Pool } from "pg";

// Next.js 개발 런타임에서 Hot Reload 시 풀 인스턴스가 계속 재생성되는 병목 방어
declare global {
  var cachedPgPool: Pool | undefined;
}

const connectionString = process.env.DATABASE_URL;

export function getPgPoolConnection(): Pool {
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL configuration in environment parameters.");
  }

  if (process.env.NODE_ENV === "production") {
    // 프로덕션 환경: 단일 커넥션 풀 인스턴스 즉시 생성 및 반환
    return new Pool({
      connectionString,
      max: 10, // 서버리스 인스턴스당 가용 커넥션 제어
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 2000,
    });
  } else {
    // 개발 환경: 글로벌 객체 캐싱을 통해 무분별한 포트 오픈 완전 무효화
    if (!globalThis.cachedPgPool) {
      globalThis.cachedPgPool = new Pool({
        connectionString,
        max: 3,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2000,
      });
      console.log("[COBIL Database] Instantiated a new global PG pooled connection server.");
    }
    return globalThis.cachedPgPool;
  }
}
