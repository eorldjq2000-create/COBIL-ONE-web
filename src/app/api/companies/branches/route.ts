import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { handleGetBranches } from "./handlers/getBranchesHandler";
import {
  handleSetPayday,
  handleCreateBranch,
  handleDeleteBranch,
  handleRenameBranch,
  BranchApiError
} from "./handlers/branchActionHandlers";

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }

    const uid = auth.uid;
    const userData = auth.userData;
    const adminDb = getAdminDb();

    return await handleGetBranches(adminDb, uid, userData as any);
  } catch (error: any) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || "Unauthorized" }, { status: auth.status || 401 });
    }
    if (!auth.userData.company_code) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userData = auth.userData;
    const adminDb = getAdminDb();
    
    // Check permission: Is Master or Director
    const permissionLevel = userData.permission_level || 10;
    const isMaster = userData.role === "master";
    if (!isMaster && permissionLevel < 90) {
      return NextResponse.json({ error: "지점 관리 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const { branchName, action, branchCodeToDelete, oldBranchName, newBranchName: newBranchNameField, payday } = body;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "Invalid request parameters" }, { status: 400 });
    }

    if (action === "set_payday") {
      return await handleSetPayday(adminDb, company_code, payday);
    }

    if (action !== "rename" && !branchName) {
      return NextResponse.json({ error: "branchName is required" }, { status: 400 });
    }

    if (action === "create") {
      return await handleCreateBranch(adminDb, company_code, branchName);
    } else if (action === "delete") {
      return await handleDeleteBranch(adminDb, company_code, branchName, branchCodeToDelete);
    } else if (action === "rename") {
      return await handleRenameBranch(adminDb, company_code, oldBranchName, newBranchNameField);
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: any) {
    if (error instanceof BranchApiError) {
      if (error.status < 500) return apiError(error, undefined, error.status);
      return NextResponse.json({ error: "초대 코드를 발급하지 못했습니다. 잠시 후 다시 시도하세요." }, { status: error.status });
    }
    return apiError(error);
  }
}
