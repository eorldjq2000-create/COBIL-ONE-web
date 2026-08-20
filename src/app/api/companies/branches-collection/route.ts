export const dynamic = 'force-dynamic';

import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export type BranchTier = 'HEADQUARTERS' | 'HUB_CENTER' | 'AGENCY_BRANCH';

export interface BranchHierarchyData {
  id: string;
  name: string;
  tier: BranchTier;
  parent_hub_id?: string;
  managed_branch_ids?: string[];
  address?: string;
  contact?: string;
  status: 'ACTIVE' | 'INACTIVE';
}

// GET /api/companies/branches-collection - 조직 3계층(HQ-HUB-AGENCY) 스코프 기반 조회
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
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const branchesSnap = await adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Branches")
      .get();

    const allBranches: BranchHierarchyData[] = branchesSnap.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        name: data.name || doc.id,
        tier: (data.tier as BranchTier) || (data.name?.includes('본사') ? 'HEADQUARTERS' : data.name?.includes('센터') ? 'HUB_CENTER' : 'AGENCY_BRANCH'),
        parent_hub_id: data.parent_hub_id || '',
        managed_branch_ids: data.managed_branch_ids || [],
        address: data.address || '',
        contact: data.contact || '',
        status: data.status || 'ACTIVE',
      };
    });

    const isHQAuth = userData.role === 'master' || userData.custom_permissions?.canViewAllBranches || userData.branch === '본사' || userData.branch === 'HQ';
    const userBranch = userData.branch;

    // RBAC 스코프 격리
    if (isHQAuth) {
      // 본사는 전체 계층(HQ, HUB, 대리점) 전체 조회
      return NextResponse.json({ branches: allBranches, scope: 'ALL_HQ' });
    }

    // 중계센터(HUB) 소속 사용자: 본인 HUB 및 관할 대리점만 조회
    const myBranchObj = allBranches.find(b => b.name === userBranch || b.id === userBranch);
    if (myBranchObj?.tier === 'HUB_CENTER') {
      const allowedIds = new Set([myBranchObj.id, ...(myBranchObj.managed_branch_ids || [])]);
      const hubScoped = allBranches.filter(b => allowedIds.has(b.id) || b.parent_hub_id === myBranchObj.id);
      return NextResponse.json({ branches: hubScoped, scope: 'HUB_SCOPED' });
    }

    // 대리점(AGENCY) 소속 사용자: 본인 대리점만 조회
    const agencyScoped = allBranches.filter(b => b.name === userBranch || b.id === userBranch);
    return NextResponse.json({ branches: agencyScoped, scope: 'AGENCY_SELF_ONLY' });
  } catch (error: any) {
    return apiError(error);
  }
}

// POST /api/companies/branches-collection - 신규 지점 등록 및 계층(tier) 구성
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
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    if (userData.role !== 'master' && !userData.custom_permissions?.canManageBranches) {
      return NextResponse.json({ error: "지점 관리 권한이 없습니다." }, { status: 403 });
    }

    const body = await request.json();
    const {
      name,
      tier = 'AGENCY_BRANCH',
      parent_hub_id = '',
      managed_branch_ids = [],
      address = '',
      contact = '',
    } = body;

    if (!name) {
      return NextResponse.json({ error: "지점명(name)은 필수입니다." }, { status: 400 });
    }

    const branchRef = adminDb.collection("Companies").doc(company_code).collection("Branches").doc();
    const branchRecord: BranchHierarchyData = {
      id: branchRef.id,
      name,
      tier: tier as BranchTier,
      parent_hub_id,
      managed_branch_ids,
      address,
      contact,
      status: 'ACTIVE',
    };

    await branchRef.set(branchRecord);

    return NextResponse.json({ success: true, id: branchRef.id, branch: branchRecord }, { status: 201 });
  } catch (error: any) {
    return apiError(error);
  }
}
