import { NextResponse } from "next/server";
import { Firestore } from "firebase-admin/firestore";

export async function handleSetPayday(adminDb: Firestore, company_code: string, payday: any) {
  if (!payday && payday !== 0) {
    return NextResponse.json({ error: "payday parameter is required" }, { status: 400 });
  }
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  await hrRef.set({ payday: String(payday) }, { merge: true });
  return NextResponse.json({ success: true, payday: String(payday) });
}

export async function handleCreateBranch(adminDb: Firestore, company_code: string, branchName: string) {
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  const generateCode = () => 'BR-' + Math.random().toString(36).substring(2, 8).toUpperCase();
  const newCode = generateCode();

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    let branches: string[] = [];
    let branchCodes: Record<string, string> = {};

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
}

export async function handleDeleteBranch(
  adminDb: Firestore,
  company_code: string,
  branchName: string,
  branchCodeToDelete?: string
) {
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new Error("HR settings not found");

    const data = hrDoc.data();
    let branches: string[] = data?.branches || [];
    let branchCodes: Record<string, string> = data?.branch_codes || {};

    branches = branches.filter((b: string) => b !== branchName);
    const codeToDelete = branchCodes[branchName];
    delete branchCodes[branchName];

    t.update(hrRef, { branches, branch_codes: branchCodes });
    const targetCode = codeToDelete || branchCodeToDelete;
    if (targetCode) {
      t.delete(adminDb.collection("BranchCodes").doc(targetCode));
    }
  });

  return NextResponse.json({ success: true });
}

export async function handleRenameBranch(
  adminDb: Firestore,
  company_code: string,
  oldBranchName?: string,
  newBranchName?: string
) {
  const finalOld = oldBranchName;
  const finalNew = newBranchName;
  if (!finalOld || !finalNew || finalOld === finalNew) {
    return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
  }

  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");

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
}
