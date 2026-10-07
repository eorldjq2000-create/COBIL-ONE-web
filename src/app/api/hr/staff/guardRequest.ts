import { guardStaffMutation, GuardResult } from "@/utils/permissions/staffMutationGuard";
import type { RankPermissionMatrix } from "@/utils/permissions/types";
import { resolveCompanyMatrix } from "@/utils/permissions/clientPermissions";

export interface StaffGuardCaller {
  uid: string;
  role?: string;
  rank?: string;
  branch?: string | null;
  custom_permissions?: any;
}

export async function runStaffGuard(
  adminDb: any,
  company_code: string,
  caller: StaffGuardCaller,
  targetUid: string,
  targetData: any,
  updates: Record<string, unknown>
): Promise<GuardResult> {
  let rankPermissionMatrix: RankPermissionMatrix | null = null;
  const compDoc = await adminDb.collection("Companies").doc(company_code).get();
  if (compDoc.exists) {
    rankPermissionMatrix = resolveCompanyMatrix(compDoc.data());
  }

  return guardStaffMutation({
    caller: {
      uid: caller.uid,
      role: caller.role,
      rank: caller.rank,
      branch: caller.branch,
      custom_permissions: caller.custom_permissions,
    },
    target: {
      uid: targetUid,
      role: targetData?.role,
      rank: targetData?.rank,
      custom_permissions: targetData?.custom_permissions,
      is_approved: targetData?.is_approved,
    },
    updates,
    callerMatrix: rankPermissionMatrix,
  });
}
