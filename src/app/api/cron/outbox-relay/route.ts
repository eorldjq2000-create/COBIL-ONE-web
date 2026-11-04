import { withCronRun } from '@/lib/cron/withCronRun';
import { apiError } from "@/lib/apiErrorResponse";
import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { getPgPoolConnection } from "@/lib/db/pgConnection";
import { getAdminDb } from "@/lib/firebase-admin";
import { processPostgresOutboxRelay } from "./outboxPostgresRelay";
import { processFirestoreOutboxRelay, type StageResult } from "./outboxFirestoreRelay";
import type { PoolClient } from "pg";

// Vercel Serverless Function 최대 실행 시간 60초 명시
export const maxDuration = 60;

async function handleGet(request: NextRequest) {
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
  const fsStages: StageResult[] = [];
  try {
    fsProcessedCount = await processFirestoreOutboxRelay(adminDb, fsStages);
  } catch (err: any) {
    return apiError(err);
  }

  const failedStages = fsStages.filter((s) => !s.ok);
  for (const failed of failedStages) {
    console.error("[outbox-relay] stage failed", failed.stage, failed.code);
  }

  const hasFailedStage = failedStages.length > 0;
  const isOk = !hasFailedStage && !postgresError;
  const heartbeat = new Date().toISOString();

  return NextResponse.json({
    ok: isOk,
    success: isOk,
    postgres: postgresError ?? "ok",
    ...(postgresError ? { postgresError } : {}),
    firestore: fsStages,
    processedCount: pgDispatchedIds.length + fsProcessedCount,
    heartbeat,
  }, { status: 200 });
}

export const GET = withCronRun('outbox-relay', handleGet);
