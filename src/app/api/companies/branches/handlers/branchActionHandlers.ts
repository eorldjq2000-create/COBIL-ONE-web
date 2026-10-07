import { NextResponse } from "next/server";
import { Firestore, FieldValue } from "firebase-admin/firestore";
import crypto from "node:crypto";
import { validateBranchName } from "@/lib/branch/branchName";
import { isHqBranch } from "@/lib/branch/isHqBranch";
import { branchesCol, findBranchByName, HQ_NAME } from "@/lib/branch/branchMaster";
import { HQ_BRANCH_UID } from "@/lib/branch/branchScope";
import { BranchApiError } from "./branchActionErrors";

export { BranchApiError };
export { handleDeleteBranch, handleRenameBranch } from "./branchActionHandlers.parts";

// 혼동 문자 0·O·1·I 제외
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CODE_ATTEMPTS = 5;

export function generateCode(): string {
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

/** 지점 생성 — 불변 ID 마스터(Branches) + 초대 코드(BranchCodes, branch_uid 포함) + HR 이름 사본을 한 트랜잭션에 */
export async function createBranchCore(adminDb: Firestore, company_code: string, rawBranchName: unknown) {
  const v = validateBranchName(rawBranchName);
  if (!v.ok) return { error: invalidNameResponse(v.reason) };
  const branchName = v.name;
  if (isHqBranch(branchName)) return { error: invalidNameResponse("RESERVED") };

  const hrRef = adminDb.collection("Companies").doc(company_code).collection("Settings").doc("HR");
  const hqRef = branchesCol(adminDb, company_code).doc(HQ_BRANCH_UID);
  const newBranchRef = branchesCol(adminDb, company_code).doc();

  const newCode = await adminDb.runTransaction(async (t) => {
    const hrDoc = await t.get(hrRef);
    const hqSnap = await t.get(hqRef);
    const branches: string[] = hrDoc.exists ? (hrDoc.data()?.branches || []) : [];
    const dup = await findBranchByName(t, adminDb, company_code, branchName);
    if (branches.some((b) => String(b).trim() === branchName) || dup) {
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

    // 본사 마스터는 첫 지점 생성 때 함께(멱등 — 거절 경로에선 쓰기 0)
    if (!hqSnap.exists) t.set(hqRef, { name: HQ_NAME, status: "ACTIVE", is_hq: true, created_at: new Date() });
    t.set(newBranchRef, { name: branchName, status: "ACTIVE", created_at: new Date() });
    t.set(hrRef, { branches: [...branches, branchName], branch_codes: FieldValue.delete() }, { merge: true });
    t.set(adminDb.collection("BranchCodes").doc(code), {
      company_code: company_code,
      branch_uid: newBranchRef.id,
      branch_name: branchName,
      created_at: new Date()
    });
    return code;
  });

  return { newCode, branch_uid: newBranchRef.id, name: branchName };
}

export async function handleCreateBranch(adminDb: Firestore, company_code: string, rawBranchName: string): Promise<NextResponse> {
  const r = await createBranchCore(adminDb, company_code, rawBranchName);
  if ("error" in r && r.error) return r.error;
  if (!("newCode" in r)) throw new BranchApiError(500, "지점 생성 실패");
  return NextResponse.json({ success: true, newCode: r.newCode, branch_uid: r.branch_uid });
}
