import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { resolveAuth } from "../handlers/resolveAuth";
import { apiError } from "@/lib/apiErrorResponse";
import { BranchApiError } from "../handlers/branchActionHandlers";
import { handleGetBranchCodes, handleReissueBranchCode } from "../handlers/branchCodeHandlers";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuth(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }
    const userData = auth.userData;
    if (!userData.company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (userData.role !== "master") {
      return NextResponse.json({ error: "대표 권한이 필요합니다." }, { status: 403 });
    }

    const adminDb = getAdminDb();
    return await handleGetBranchCodes(adminDb, userData.company_code);
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuth(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }
    const userData = auth.userData;
    if (!userData.company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (userData.role !== "master") {
      return NextResponse.json({ error: "대표 권한이 필요합니다." }, { status: 403 });
    }

    const body = await request.json();
    const { action, branch_name } = body;

    if (action !== "reissue" || !branch_name) {
      return NextResponse.json({ error: "Invalid action or branch_name" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    return await handleReissueBranchCode(adminDb, userData.company_code, branch_name);
  } catch (error: any) {
    if (error instanceof BranchApiError) {
      if (error.status < 500) return apiError(error, undefined, error.status);
      return NextResponse.json({ error: "초대 코드를 발급하지 못했습니다. 잠시 후 다시 시도하세요." }, { status: error.status });
    }
    return apiError(error);
  }
}
