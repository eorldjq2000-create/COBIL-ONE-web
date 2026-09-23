import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { createMonthlyFinanceSnapshots } from "@/services/finance-snapshot.service";

// Vercel Cron Endpoint (e.g. 0 0 1 * *)
export async function GET(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await createMonthlyFinanceSnapshots();

    return NextResponse.json({ success: true, message: "Finance snapshots created successfully." });
  } catch (error: any) {
    return apiError(error);
  }
}
