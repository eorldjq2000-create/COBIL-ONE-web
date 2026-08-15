import { NextRequest, NextResponse } from "next/server";
import { getPgPoolConnection } from "@/lib/db/pgConnection";
import { getAdminDb } from "@/lib/firebase-admin";
import { processPostgresOutboxRelay } from "./outboxPostgresRelay";
import { processFirestoreOutboxRelay } from "./outboxFirestoreRelay";

// Vercel Serverless Function 최대 실행 시간 60초 명시
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  // 크론 트리거 전용 헤더 토큰 검증 수행
  const authHeader = request.headers.get("Authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET_TOKEN}`) {
    return NextResponse.json({ error: "Unauthorized scheduling call." }, { status: 401 });
  }

  const pool = getPgPoolConnection();
  const client = await pool.connect();
  const adminDb = getAdminDb();

  try {
    await client.query("BEGIN;");

    const dispatchedIds = await processPostgresOutboxRelay(client, adminDb);

    await client.query("COMMIT;");

    const fsProcessedCount = await processFirestoreOutboxRelay(adminDb);

    return NextResponse.json({
      success: true,
      processedCount: dispatchedIds.length + fsProcessedCount,
      heartbeat: new Date().toISOString()
    });
  } catch (err) {
    await client.query("ROLLBACK;");
    const error = err as Error;
    return NextResponse.json({ error: "Outbox Engine Task Failure: " + error.message }, { status: 500 });
  } finally {
    client.release();
  }
}
