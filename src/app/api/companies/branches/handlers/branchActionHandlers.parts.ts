import { NextResponse } from "next/server";
import { Firestore, FieldValue } from "firebase-admin/firestore";
import { validateBranchName } from "@/lib/branch/branchName";
import { branchesCol, findBranchByName } from "@/lib/branch/branchMaster";
import { BranchApiError } from "./branchActionErrors";

const USER_BATCH = 450;

export async function handleDeleteBranch(adminDb: Firestore, company_code: string, branchName: string) {
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  const target = await findBranchByName(adminDb, adminDb, company_code, branchName);

  // 소속 직원: 이름 일치 + (마스터가 있으면) branch_uid 일치 — 한 명이라도 있으면 409
  const byName = await adminDb.collection("Users")
    .where("company_code", "==", company_code).where("branch", "==", branchName).limit(1).get();
  let staffCount = byName.size;
  if (target?.uid) {
    const byUid = await adminDb.collection("Users")
      .where("company_code", "==", company_code).where("branch_uid", "==", target.uid).limit(1).get();
    staffCount += byUid.size;
  }
  if (staffCount > 0) {
    throw new BranchApiError(409, "소속 직원이 있는 지점은 삭제할 수 없습니다. 직원을 다른 지점으로 옮긴 뒤 삭제하세요.");
  }

  const codeSnap = await adminDb.collection("BranchCodes")
    .where("company_code", "==", company_code).where("branch_name", "==", branchName).get();

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    const data = hrDoc.data();
    let branches: string[] = data?.branches || [];
    if (!branches.includes(branchName)) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    branches = branches.filter((b: string) => b !== branchName);

    const legacyCode = data?.branch_codes?.[branchName];
    const legacyCodeDoc = legacyCode ? await t.get(adminDb.collection("BranchCodes").doc(legacyCode)) : null;

    t.update(hrRef, { branches, branch_codes: FieldValue.delete() });
    for (const doc of codeSnap.docs) t.delete(doc.ref);
    if (legacyCode && legacyCodeDoc?.exists && legacyCodeDoc.data()?.company_code === company_code) {
      t.delete(adminDb.collection("BranchCodes").doc(legacyCode));
    }
    // 마스터는 문서 삭제가 아니라 상태 변경(D-7 — 과거 문서의 branch_uid 가 가리킬 곳 유지)
    if (target?.uid) t.update(branchesCol(adminDb, company_code).doc(target.uid), { status: "DELETED", deleted_at: new Date() });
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
  if (!finalOld || !newBranchName || finalOld === newBranchName) {
    return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
  }
  const v = validateBranchName(newBranchName);
  if (!v.ok) return NextResponse.json({ error: "지점 이름을 사용할 수 없습니다.", reason: v.reason }, { status: 400 });
  const finalNew = v.name;
  if (finalOld === finalNew) {
    return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
  }

  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  const target = await findBranchByName(adminDb, adminDb, company_code, finalOld);
  const codeSnap = await adminDb.collection("BranchCodes")
    .where("company_code", "==", company_code).where("branch_name", "==", finalOld).get();

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    const data = hrDoc.data()!;
    let branches: string[] = data.branches || [];
    if (!branches.includes(finalOld)) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    const dup = await findBranchByName(t, adminDb, company_code, finalNew);
    if (branches.some((b) => String(b).trim() === finalNew) || dup) {
      throw new BranchApiError(409, "이미 같은 이름의 지점이 있습니다.");
    }
    branches = branches.map((b: string) => (b === finalOld ? finalNew : b));

    for (const doc of codeSnap.docs) t.update(doc.ref, { branch_name: finalNew });
    t.update(hrRef, { branches, branch_codes: FieldValue.delete() });
    if (target?.uid) t.update(branchesCol(adminDb, company_code).doc(target.uid), { name: finalNew, updated_at: new Date() });
  });

  // 소속 직원 branch 이름 갱신 — branch_uid 일치 또는 옛 이름 일치(복합 인덱스 회피, 450건 단위 배치)
  const usersSnap = await adminDb.collection("Users").where("company_code", "==", company_code).get();
  const refs = usersSnap.docs
    .filter((d) => {
      const u = d.data();
      return u.branch === finalOld || (target?.uid && u.branch_uid === target.uid);
    })
    .map((d) => d.ref);
  for (let i = 0; i < refs.length; i += USER_BATCH) {
    const batch = adminDb.batch();
    refs.slice(i, i + USER_BATCH).forEach((r) => batch.update(r, { branch: finalNew }));
    await batch.commit();
  }

  return NextResponse.json({ success: true, updatedStaff: usersSnap.size });
}
