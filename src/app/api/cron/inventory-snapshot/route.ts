import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { createMonthlyInventorySnapshot } from "@/services/snapshot.service";

export const maxDuration = 60; // 60 seconds max timeout for Vercel Cron

export async function POST(request: Request) {
  // Cron 비밀키 검증 (보안)
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getAdminDb();
  const results = [];
  const BATCH_SIZE = 50;
  let lastDoc: FirebaseFirestore.DocumentSnapshot | null = null;
  let hasMore = true;

  try {
    // 배치 커서 기반 페이지네이션으로 전체 스캔 타임아웃 방어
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
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("Cron inventory snapshot error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", message: error.message },
      { status: 500 }
    );
  }
}
