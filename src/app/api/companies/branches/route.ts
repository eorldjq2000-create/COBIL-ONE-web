import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { handleGetBranches } from "./handlers/getBranchesHandler";
import {
  handleSetPayday,
  handleCreateBranch,
  handleDeleteBranch,
  handleRenameBranch
} from "./handlers/branchActionHandlers";

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;

    return await handleGetBranches(adminDb, uid, userData);
  } catch (error: any) {
    console.error("Branch fetch error:", error);
    return NextResponse.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();

    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
    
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
    console.error("Branch management error:", error);
    return NextResponse.json({ error: error.message || "서버 오류가 발생했습니다." }, { status: 500 });
  }
}
