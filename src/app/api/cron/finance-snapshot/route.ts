import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { createMonthlyFinanceSnapshots } from "@/services/finance-snapshot.service";
import { withCronRun } from "@/lib/cron/withCronRun";

// Vercel Cron Endpoint (e.g. 0 0 1 * *)
async function handleGet(request: Request) {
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

export const GET = withCronRun('finance-snapshot', handleGet);
