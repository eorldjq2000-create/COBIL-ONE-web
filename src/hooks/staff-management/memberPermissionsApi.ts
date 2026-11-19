import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import { v2Fetch } from "@/lib/v2/client";
import { V2Error } from "@/lib/v2/errors";
import type { useApiClient } from "@/lib/apiClient";
import type { UserPermissions } from "@/contexts/AuthContext";
import type { StaffUser } from "./types";

export const MEMBER_PERMISSION_KEYS = [
  "canViewClients", "canViewOrders", "canApproveOrders", "canViewTransactions", "canViewFinance",
  "canViewSales", "canViewProduction", "canViewLogistics", "canViewHR", "canViewApproval",
  "canWriteFinance", "canWriteSales", "canWritePurchase", "canWriteLogistics", "canWriteProduction",
  "canWriteHR", "canViewAllPayroll", "canViewEvaluations", "canViewAllBranches",
  "canViewAllBranchFinance", "canManageWarehouse", "canViewWarehouse", "canManageEmployeeId",
] as const;

export function toMemberPermissionPayload(
  perms: Record<string, unknown> | null | undefined,
): Record<string, true> {
  const payload: Record<string, true> = {};
  for (const key of MEMBER_PERMISSION_KEYS) {
    if (perms?.[key] === true) {
      payload[key] = true;
    }
  }
  return payload;
}

export function memberPermissionsPath(memberId: string): string {
  return `/api/v2/members/${encodeURIComponent(memberId)}/permissions`;
}

export async function saveMemberPermissions(
  memberId: string,
  companyId: string | undefined,
  perms: Record<string, unknown>,
) {
  return v2Fetch(memberPermissionsPath(memberId), {
    method: "PUT",
    companyId,
    body: JSON.stringify(toMemberPermissionPayload(perms)),
  });
}

export async function saveLegacyCustomPermissions(
  apiFetch: ReturnType<typeof useApiClient>,
  callApi: (url: string, body: any) => Promise<any>,
  user: StaffUser,
  perms: UserPermissions,
) {
  const res = await apiFetch(`/api/v2/r/employees/${user.uid}`, {
    method: "PATCH",
    body: JSON.stringify({
      custom_permissions: perms,
      row_version: (user as any).row_version ?? 1,
    }),
  });
  if (!res.ok) {
    await callApi("/api/hr/staff", {
      targetUid: user.uid,
      updates: { custom_permissions: perms },
    });
  }
}

export function permissionSaveErrorMessage(e: unknown): string {
  return e instanceof Error && e.message ? `저장 실패: ${e.message}` : "저장 실패";
}

// 서버 권한 읽기 상태 — ready 가 아니면 저장을 막는다(PUT 은 전체 교체라 다 읽기 전 저장하면 낡은 권한으로 덮인다, PGR107 후속)
export type PermissionsLoadState = "ready" | "loading" | "error";

export function useMemberPermissionsLoader(
  user: StaffUser | null,
  companyId: string | undefined,
  setPerms: Dispatch<SetStateAction<UserPermissions>>,
): PermissionsLoadState {
  const [loadState, setLoadState] = useState<PermissionsLoadState>("ready");
  useEffect(() => {
    setPerms({ ...(user?.custom_permissions ?? {}) });
    if (!user?.member_id) {
      setLoadState("ready");
      return;
    }
    setLoadState("loading");
    const controller = new AbortController();
    v2Fetch<{ permissions?: Record<string, unknown> }>(memberPermissionsPath(user.member_id), {
      companyId,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) return;
        setPerms(toMemberPermissionPayload(data?.permissions) as UserPermissions);
        setLoadState("ready");
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setLoadState("error");
        const code = e instanceof V2Error ? e.code : "";
        if (code === "MFA_REQUIRED") return;
        if (code === "OWNER_REQUIRED") {
          toast.error("직원 권한은 회사 대표 계정만 보고 바꿀 수 있습니다");
          return;
        }
        toast.error(
          e instanceof Error && e.message
            ? `현재 권한을 불러오지 못했습니다: ${e.message}`
            : "현재 권한을 불러오지 못했습니다",
        );
      });
    return () => controller.abort();
  }, [user, companyId, setPerms]);
  return loadState;
}
