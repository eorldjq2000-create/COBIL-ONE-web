import { NextResponse } from "next/server";
import { createMonthlyFinanceSnapshots } from "@/services/finance-snapshot.service";

// Vercel Cron Endpoint (e.g. 0 0 1 * *)
export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    // cron 인증 키 (환경변수 매칭)
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await createMonthlyFinanceSnapshots();

    return NextResponse.json({ success: true, message: "Finance snapshots created successfully." });
  } catch (error) {
    console.error("[CRON Finance Snapshot Error]:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
