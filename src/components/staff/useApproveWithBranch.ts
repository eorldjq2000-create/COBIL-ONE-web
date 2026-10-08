"use client";

import { useState, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { StaffUser } from "@/hooks/useStaffManagement";
import {
  approvalMode,
  branchOptions,
  approveBody,
  BranchItem,
  BranchOption,
} from "./approveWithBranch.logic";

export interface UseApproveWithBranchReturn {
  requestApprove: (user: StaffUser) => Promise<void> | void;
  modalUser: StaffUser | null;
  branchOptions: BranchOption[];
  confirm: (branchUid: string) => Promise<void>;
  closeModal: () => void;
  isSubmitting: boolean;
}

export function useApproveWithBranch(
  handleToggleApprove: (user: StaffUser) => void
): UseApproveWithBranchReturn {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { t } = useLanguage();

  const [modalUser, setModalUser] = useState<StaffUser | null>(null);
  const [branchList, setBranchList] = useState<BranchItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const requestApprove = useCallback(
    async (user: StaffUser) => {
      const switchOn = appUser?.branch_isolation === true;
      const mode = approvalMode(user, switchOn);

      if (mode === "plain") {
        handleToggleApprove(user);
        return;
      }

      try {
        const res = await apiFetch("/api/companies/branches");
        if (!res.ok) {
          toast.error(t("상태 변경 실패"));
          return;
        }
        const data = await res.json();
        const list: BranchItem[] = Array.isArray(data?.branch_list) ? data.branch_list : [];
        setBranchList(list);
        setModalUser(user);
      } catch (e) {
        console.error(e);
        toast.error(t("상태 변경 실패"));
      }
    },
    [appUser?.branch_isolation, handleToggleApprove, apiFetch, t]
  );

  const confirm = useCallback(
    async (branchUid: string) => {
      if (isSubmitting || !modalUser) return;
      setIsSubmitting(true);

      try {
        const body = approveBody(modalUser, branchUid);
        const res = await apiFetch("/api/hr/staff", {
          method: "POST",
          body: JSON.stringify(body),
        });

        if (res.ok) {
          toast.success(t("직원 승인 완료"));
          setModalUser(null);
        } else {
          const data = await res.json().catch(() => ({}));
          if (data?.code === "BRANCH_NOT_FOUND" || data?.error === "BRANCH_NOT_FOUND") {
            toast.error(t("지점이 삭제되었습니다. 다시 선택하세요."));
          } else {
            toast.error(t("상태 변경 실패"));
          }
        }
      } catch (e) {
        console.error(e);
        toast.error(t("상태 변경 실패"));
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, modalUser, apiFetch, t]
  );

  const closeModal = useCallback(() => {
    if (isSubmitting) return;
    setModalUser(null);
  }, [isSubmitting]);

  return {
    requestApprove,
    modalUser,
    branchOptions: branchOptions(branchList),
    confirm,
    closeModal,
    isSubmitting,
  };
}
