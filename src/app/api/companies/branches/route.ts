import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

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

    // 3개 쿼리 동시 실행 (순차 → 병렬로 개선)
    const [hrDoc, transfersSnap, usersSnap] = await Promise.all([
      adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR").get(),
      adminDb.collection("Companies").doc(company_code).collection("BranchTransfers").get(),
      adminDb.collection("Users").where("company_code", "==", company_code).get()
    ]);

    // 명시적 HR 권한 검사 (RBAC & Permission Level)
    const isMaster = userData.role === "master";
    const isAdmin = userData.role === "admin";
    const permissionLevel = userData.permission_level || 10;
    const hasHrPermission = isMaster || isAdmin || permissionLevel >= 80 || userData.custom_permissions?.canViewHR === true || userData.custom_permissions?.canViewAllPayroll === true;

    const hrData = hrDoc.data() || {};
    const transfers = transfersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // staff: 화이트리스트(Whitelist) 방식의 엄격한 민감 정보 마스킹 적용
    const staff = usersSnap.docs.map(doc => {
      const d = doc.data();
      const isSelf = doc.id === uid;

      // HR 관리자이거나 본인 프로필인 경우: 세부 관리자 화이트리스트 필드 제공
      if (hasHrPermission || isSelf) {
        return {
          uid: doc.id,
          user_name: d.user_name,
          email: d.email,
          role: d.role,
          rank: d.role === "master" ? "대표" : (d.rank || "사원"),
          branch: d.branch,
          is_approved: d.is_approved,
          joined_at: d.joined_at,
          custom_permissions: d.custom_permissions
        };
      }

      // 일반 사용자가 타 직원을 조회할 때: 업무용 필수 최소 화이트리스트 필드만 제공 (민감 정보 차단)
      return {
        uid: doc.id,
        user_name: d.user_name,
        branch: d.branch || "본사",
        rank: d.rank || "사원"
      };
    });

    return NextResponse.json({
      branches: hrData.branches || [],
      branch_codes: hrData.branch_codes || {},
      payday: hrData.payday || '',
      transfers: hasHrPermission ? transfers : transfers.filter((t: any) => t.staff_uid === uid),
      staff: staff
    });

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
      if (!payday && payday !== 0) {
        return NextResponse.json({ error: "payday parameter is required" }, { status: 400 });
      }
      const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
      await hrRef.set({ payday: String(payday) }, { merge: true });
      return NextResponse.json({ success: true, payday: String(payday) });
    }

    if (action !== "rename" && !branchName) {
      return NextResponse.json({ error: "branchName is required" }, { status: 400 });
    }

    const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
    
    if (action === "create") {
      const generateCode = () => 'BR-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      const newCode = generateCode();

      await adminDb.runTransaction(async (t) => {
        const hrDoc = await t.get(hrRef);
        let branches = [];
        let branchCodes = {};
        
        if (hrDoc.exists) {
          const data = hrDoc.data();
          branches = data?.branches || [];
          branchCodes = data?.branch_codes || {};
        }

        if (branches.includes(branchName)) {
          throw new Error("이미 존재하는 지점입니다.");
        }

        branches.push(branchName);
        branchCodes[branchName] = newCode;

        t.set(hrRef, { branches, branch_codes: branchCodes }, { merge: true });
        t.set(adminDb.collection("BranchCodes").doc(newCode), {
          company_code: company_code,
          branch_name: branchName,
          created_at: new Date()
        });
      });

      return NextResponse.json({ success: true, newCode });
    } else if (action === "delete") {
      await adminDb.runTransaction(async (t) => {
        const hrDoc = await t.get(hrRef);
        if (!hrDoc.exists) throw new Error("HR settings not found");
        
        const data = hrDoc.data();
        let branches = data?.branches || [];
        let branchCodes = data?.branch_codes || {};
        
        branches = branches.filter((b: string) => b !== branchName);
        const codeToDelete = branchCodes[branchName];
        delete branchCodes[branchName];

        t.update(hrRef, { branches, branch_codes: branchCodes });
        if (codeToDelete || branchCodeToDelete) {
          t.delete(adminDb.collection("BranchCodes").doc(codeToDelete || branchCodeToDelete));
        }
      });
      return NextResponse.json({ success: true });
    } else if (action === "rename") {
      const finalOld = oldBranchName;
      const finalNew = newBranchNameField;
      if (!finalOld || !finalNew || finalOld === finalNew) {
        return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
      }

      await adminDb.runTransaction(async (t) => {
        const hrDoc = await t.get(hrRef);
        if (!hrDoc.exists) throw new Error("HR settings not found");
        const data = hrDoc.data()!;
        let branches: string[] = data.branches || [];
        let branchCodes: Record<string, string> = data.branch_codes || {};

        if (!branches.includes(finalOld)) throw new Error("존재하지 않는 지점입니다.");
        if (branches.includes(finalNew)) throw new Error("이미 동일한 이름의 지점이 있습니다.");

        branches = branches.map((b: string) => b === finalOld ? finalNew : b);
        const code = branchCodes[finalOld];
        if (code) {
          branchCodes[finalNew] = code;
          delete branchCodes[finalOld];
          t.update(adminDb.collection("BranchCodes").doc(code), { branch_name: finalNew });
        }
        t.update(hrRef, { branches, branch_codes: branchCodes });
      });

      // 해당 지점 소속 직원 branch 필드 일괄 업데이트 (복합 인덱스 회피)
      const usersSnap = await adminDb.collection("Users").where("company_code", "==", company_code).get();
      const batch = adminDb.batch();
      let updatedCount = 0;
      usersSnap.docs.forEach(d => {
        if (d.data().branch === finalOld) {
          batch.update(d.ref, { branch: finalNew });
          updatedCount++;
        }
      });
      if (updatedCount > 0) await batch.commit();

      return NextResponse.json({ success: true, updatedStaff: usersSnap.size });
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Branch management error:", error);
    return NextResponse.json({ error: error.message || "서버 오류가 발생했습니다." }, { status: 500 });
  }
}
