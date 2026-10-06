import { NextResponse } from "next/server";
import { Firestore } from "firebase-admin/firestore";
import crypto from "node:crypto";
import { validateBranchName } from "@/lib/branch/branchName";

/** 트랜잭션 안에서 던져 route 가 상태코드로 바꾸는 구분 가능한 오류(500 방지) */
export class BranchApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "BranchApiError";
  }
}

// 혼동 문자 0·O·1·I 제외
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CODE_ATTEMPTS = 5;

function generateCode(): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return "BR-" + s;
}

function invalidNameResponse(reason: string) {
  return NextResponse.json({ error: "지점 이름을 사용할 수 없습니다.", reason }, { status: 400 });
}

export async function handleSetPayday(adminDb: Firestore, company_code: string, payday: any) {
  if (!payday && payday !== 0) {
    return NextResponse.json({ error: "payday parameter is required" }, { status: 400 });
  }
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  await hrRef.set({ payday: String(payday) }, { merge: true });
  return NextResponse.json({ success: true, payday: String(payday) });
}

export async function handleCreateBranch(adminDb: Firestore, company_code: string, rawBranchName: string) {
  const v = validateBranchName(rawBranchName);
  if (!v.ok) return invalidNameResponse(v.reason);
  const branchName = v.name;
  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");

  const newCode = await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    let branches: string[] = [];
    let branchCodes: Record<string, string> = {};

    if (hrDoc.exists) {
      const data = hrDoc.data();
      branches = data?.branches || [];
      branchCodes = data?.branch_codes || {};
    }

    if (branches.includes(branchName)) {
      throw new BranchApiError(409, "이미 같은 이름의 지점이 있습니다.");
    }

    // 모든 get 은 쓰기 전에: 충돌하지 않는 코드를 먼저 확정
    let code = "";
    for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
      const candidate = generateCode();
      const snap = await t.get(adminDb.collection("BranchCodes").doc(candidate));
      if (!snap.exists) { code = candidate; break; }
    }
    if (!code) throw new BranchApiError(503, "초대 코드를 발급하지 못했습니다. 잠시 후 다시 시도하세요.");

    branches.push(branchName);
    branchCodes[branchName] = code;

    t.set(hrRef, { branches, branch_codes: branchCodes }, { merge: true });
    t.set(adminDb.collection("BranchCodes").doc(code), {
      company_code: company_code,
      branch_name: branchName,
      created_at: new Date()
    });
    return code;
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

  const staffSnap = await adminDb.collection("Users")
    .where("company_code", "==", company_code)
    .where("branch", "==", branchName)
    .limit(1)
    .get();
  if (staffSnap.size > 0) {
    throw new BranchApiError(409, "소속 직원이 있는 지점은 삭제할 수 없습니다. 직원을 다른 지점으로 옮긴 뒤 삭제하세요.");
  }

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new BranchApiError(404, "존재하지 않는 지점입니다.");

    const data = hrDoc.data();
    let branches: string[] = data?.branches || [];
    let branchCodes: Record<string, string> = data?.branch_codes || {};
    if (!branches.includes(branchName)) throw new BranchApiError(404, "존재하지 않는 지점입니다.");

    branches = branches.filter((b: string) => b !== branchName);
    const targetCode = branchCodes[branchName];
    delete branchCodes[branchName];

    let targetCodeDoc = null;
    if (targetCode) {
      targetCodeDoc = await t.get(adminDb.collection("BranchCodes").doc(targetCode));
    }

    t.update(hrRef, { branches, branch_codes: branchCodes });

    if (targetCode && targetCodeDoc?.exists && targetCodeDoc.data()?.company_code === company_code) {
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
  if (!finalOld || !newBranchName || finalOld === newBranchName) {
    return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
  }
  const v = validateBranchName(newBranchName);
  if (!v.ok) return invalidNameResponse(v.reason);
  const finalNew = v.name;
  if (finalOld === finalNew) {
    return NextResponse.json({ error: "변경할 이름이 유효하지 않습니다." }, { status: 400 });
  }

  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");

  await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    if (!hrDoc.exists) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    const data = hrDoc.data()!;
    let branches: string[] = data.branches || [];
    let branchCodes: Record<string, string> = data.branch_codes || {};

    if (!branches.includes(finalOld)) throw new BranchApiError(404, "존재하지 않는 지점입니다.");
    if (branches.includes(finalNew)) throw new BranchApiError(409, "이미 같은 이름의 지점이 있습니다.");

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
