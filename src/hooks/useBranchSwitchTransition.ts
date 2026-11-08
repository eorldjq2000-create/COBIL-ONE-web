import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { isCompanyWide } from "@/lib/branch/branchScope";
import type { AppUser } from "@/contexts/auth/types";
import {
  nextConfirmed,
  shouldPurgeOnSwitch,
  type ConfirmedIsolationState,
} from "./branchSwitchTransition.logic";

export function useBranchSwitchTransition(
  appUser: AppUser | null | undefined
): void {
  const { t } = useLanguage();
  const prevConfirmedRef = useRef<ConfirmedIsolationState>(undefined);

  useEffect(() => {
    if (!appUser || typeof window === "undefined") return;

    const state = appUser.branch_isolation_state;
    const cc = appUser.company_code;
    const uid = appUser.uid;

    if (!cc || !uid) {
      prevConfirmedRef.current = nextConfirmed(prevConfirmedRef.current, state);
      return;
    }

    const storageKey = `branchPurged:${cc}:${uid}`;
    let alreadyPurged = false;
    let canAccessStorage = false;

    try {
      alreadyPurged = window.sessionStorage.getItem(storageKey) === "1";
      canAccessStorage = true;
    } catch {
      canAccessStorage = false;
    }

    const companyWide = isCompanyWide(appUser);
    const shouldPurge =
      canAccessStorage &&
      shouldPurgeOnSwitch(
        prevConfirmedRef.current,
        state,
        companyWide,
        alreadyPurged
      );

    if (shouldPurge) {
      let marked = false;
      try {
        window.sessionStorage.setItem(storageKey, "1");
        marked = true;
      } catch {
        marked = false;
      }

      if (marked) {
        toast(t("지점별 데이터 분리가 켜져 화면을 새로 고칩니다."));
        // 🚀 [W4 X-S] Firestore 강제 새로고침 대신 범위별 v2 캐시 무효화 이벤트 발행
        window.dispatchEvent(
          new CustomEvent("v2_cache_invalidate", {
            detail: { companyCode: cc, uid, scope: "branch_transition" },
          })
        );
      }
    }

    prevConfirmedRef.current = nextConfirmed(prevConfirmedRef.current, state);
  }, [appUser, t]);
}
