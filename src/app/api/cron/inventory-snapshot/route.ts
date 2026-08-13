import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { createMonthlyInventorySnapshot } from "@/services/snapshot.service";

export async function POST(request: Request) {
  // Cron 비밀키 검증 (보안)
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET_KEY}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getAdminDb();
  const companiesSnap = await db.collection("Companies").get();
  const results = [];

  // 전체 고객사 순회하며 월말 스냅샷 생성
  for (const companyDoc of companiesSnap.docs) {
    const company_code = companyDoc.id;
    const result = await createMonthlyInventorySnapshot(company_code);
    results.push({ company_code, ...result });
  }

  return NextResponse.json({ success: true, processedCount: results.length });
}
