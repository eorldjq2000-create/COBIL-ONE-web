import { NextResponse } from "next/server";
import { apiError } from "@/lib/apiErrorResponse";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { getAdminDb } from "@/lib/firebase-admin";
import { createMonthlyInventorySnapshot } from "@/services/snapshot.service";
import { withCronRun } from "@/lib/cron/withCronRun";

export const maxDuration = 60; // 60 seconds max timeout for Vercel Cron

async function handlePost(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getAdminDb();
  const results = [];
  const BATCH_SIZE = 50;
  let lastDoc: FirebaseFirestore.DocumentSnapshot | null = null;
  let hasMore = true;

  try {
    while (hasMore) {
      let query = db.collection("Companies").limit(BATCH_SIZE);
      if (lastDoc) {
        query = query.startAfter(lastDoc);
      }

      const snap = await query.get();
      if (snap.empty) {
        hasMore = false;
        break;
      }

      for (const companyDoc of snap.docs) {
        const company_code = companyDoc.id;
        try {
          const result = await createMonthlyInventorySnapshot(company_code);
          results.push({ company_code, status: "SUCCESS", ...result });
        } catch (compErr: any) {
          console.error(`[CRON_SNAPSHOT_FAIL] company: ${company_code}`, compErr);
          results.push({ company_code, status: "FAIL", error: compErr.message });
        }
      }

      if (snap.docs.length < BATCH_SIZE) {
        hasMore = false;
      } else {
        lastDoc = snap.docs[snap.docs.length - 1];
      }
    }

    return NextResponse.json({
      success: true,
      processedCount: results.length,
      processed: results.length,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    return apiError(error, '재고 스냅샷 생성 중 서버 오류가 발생했습니다.', 500);
  }
}

export const POST = withCronRun('inventory-snapshot', handlePost);
export const GET = withCronRun('inventory-snapshot', handlePost);
