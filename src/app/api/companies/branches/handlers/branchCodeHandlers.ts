import { NextResponse } from "next/server";
import { Firestore } from "firebase-admin/firestore";
import { generateCode, BranchApiError } from "./branchActionHandlers";

export async function handleGetBranchCodes(adminDb: Firestore, company_code: string) {
  const snap = await adminDb.collection("BranchCodes")
    .where("company_code", "==", company_code)
    .get();

  const codes = snap.docs.map(doc => ({
    branch_name: doc.data().branch_name,
    code: doc.id
  }));

  return NextResponse.json({ codes });
}

export async function handleReissueBranchCode(
  adminDb: Firestore,
  company_code: string,
  branchName: string
) {
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");

  const oldCodesSnap = await adminDb.collection("BranchCodes")
    .where("company_code", "==", company_code)
    .where("branch_name", "==", branchName)
    .get();

  const newCode = await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    const branches: string[] = hrDoc.data()?.branches || [];
    if (!branches.includes(branchName)) {
      throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    }

    let code = "";
    for (let i = 0; i < 5; i++) {
      const candidate = generateCode();
      const snap = await t.get(adminDb.collection("BranchCodes").doc(candidate));
      if (!snap.exists) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new BranchApiError(503, "초대 코드를 발급하지 못했습니다. 잠시 후 다시 시도하세요.");
    }

    t.set(adminDb.collection("BranchCodes").doc(code), {
      company_code,
      branch_name: branchName,
      created_at: new Date()
    });

    for (const doc of oldCodesSnap.docs) {
      t.delete(doc.ref);
    }

    return code;
  });

  return NextResponse.json({ code: newCode });
}
