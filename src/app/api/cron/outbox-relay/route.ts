import { apiError } from "@/lib/apiErrorResponse";
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { getPgPoolConnection } from "@/lib/db/pgConnection";
import { getAdminDb } from "@/lib/firebase-admin";
import { processPostgresOutboxRelay } from "./outboxPostgresRelay";
import { processFirestoreOutboxRelay } from "./outboxFirestoreRelay";
import type { PoolClient } from "pg";

// Vercel Serverless Function 최대 실행 시간 60초 명시
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  // 크론 트리거 전용 헤더 토큰 검증 수행
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized scheduling call." }, { status: 401 });
  }

  const adminDb = getAdminDb();
  let client: PoolClient | null = null;
  let postgresError: string | null = null;
  let pgDispatchedIds: string[] = [];

  try {
    const pool = getPgPoolConnection();
    client = await pool.connect();
    let hasBegun = false;
    try {
      await client.query("BEGIN;");
      hasBegun = true;
      pgDispatchedIds = await processPostgresOutboxRelay(client, adminDb);
      await client.query("COMMIT;");
    } catch (innerErr) {
      if (hasBegun) {
        try {
          await client.query("ROLLBACK;");
        } catch {
          // 실패해도 삼킴
        }
      }
      throw innerErr;
    }
  } catch (err: any) {
    postgresError = "POSTGRES_UNAVAILABLE";
  } finally {
    if (client) {
      client.release();
    }
  }

  let fsProcessedCount = 0;
  try {
    fsProcessedCount = await processFirestoreOutboxRelay(adminDb);
  } catch (err: any) {
    return apiError(err);
  }

  const heartbeat = new Date().toISOString();

  if (postgresError) {
    return NextResponse.json({
      success: false,
      postgresError,
      processedCount: fsProcessedCount,
      heartbeat,
    }, { status: 200 });
  }

  return NextResponse.json({
    success: true,
    processedCount: pgDispatchedIds.length + fsProcessedCount,
    heartbeat,
  });
}
