import { useEffect } from "react";
import { User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { AppUser } from "./types";
import { buildAppUserFromData } from "./buildAppUser";
import {
  checkWithdrawalAndSingleSession,
  handleTokenRefreshOnChange,
} from "./userValidationHelpers";
import { toast } from "sonner";

interface UseUserDocSubscriptionParams {
  currentUser: User | null;
  setAppUser: (user: AppUser | null) => void;
  setLoading: (loading: boolean) => void;
}

export function useUserDocSubscription({
  currentUser,
  setAppUser,
  setLoading,
}: UseUserDocSubscriptionParams) {
  useEffect(() => {
    if (!currentUser?.uid) {
      setAppUser(null);
      return;
    }

    let offlineTimeout: NodeJS.Timeout | null = null;
    let isAdminFlag = false;
    let baseUserData: any = null;
    let companyDataCache: any = null;
    let unsubscribeCompany: (() => void) | null = null;
    let previousCompanyCode: string | null = null;

    offlineTimeout = setTimeout(() => {
      if (typeof window !== "undefined") {
        const cached = localStorage.getItem("cachedAppUser");
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            if (parsed && parsed.uid === currentUser.uid) {
              setAppUser(parsed);
              setLoading(false);
            }
          } catch (e) {
            console.error("로컬 회원정보 캐시 파싱 실패:", e);
          }
        }
      }
    }, 2000);

    let hasPinSetFlag = false;
    let unsubscribeSecurity: (() => void) | null = null;

    unsubscribeSecurity = onSnapshot(
      doc(db, "Users", currentUser.uid, "Private", "security"),
      (secSnap) => {
        hasPinSetFlag = secSnap.exists() && !!secSnap.data()?.pin_hash;
        updateAppUser();
      },
      (secErr) => {
        console.warn("Security doc fetch error (offline):", secErr);
      }
    );

    const updateAppUser = () => {
      const builtUser = buildAppUserFromData(
        currentUser,
        baseUserData,
        companyDataCache,
        hasPinSetFlag,
        isAdminFlag
      );
      if (builtUser) {
        const u = builtUser as any;
        if (u.trial_ends_at === undefined) {
          u.trial_ends_at = companyDataCache?.trial_ends_at ?? baseUserData?.trial_ends_at ?? null;
        }
        if (u.created_at === undefined) {
          u.created_at = companyDataCache?.created_at ?? baseUserData?.created_at ?? null;
        }
        if (u.subscription_end_date === undefined || u.subscription_end_date === null) {
          u.subscription_end_date = companyDataCache?.subscription_end_date ?? companyDataCache?.subscriptionEndDate ?? null;
        }
      }
      setAppUser(builtUser);
    };

    const unsubscribeAdmin = onSnapshot(
      doc(db, "Admins", currentUser.uid),
      (docSnap) => {
        isAdminFlag = docSnap.exists();
        if (isAdminFlag) {
          toast.error("관리자 권한은 일반 사용자 웹앱에 접근할 수 없습니다.");
          signOut(auth);
        } else {
          updateAppUser();
        }
      },
      (error) => {
        console.warn("Admins snapshot error (offline):", error);
      }
    );

    let prevRole: string | undefined = undefined;
    let prevPermLevel: number | undefined = undefined;

    const unsubscribeAppUser = onSnapshot(
      doc(db, "Users", currentUser.uid),
      (docSnap) => {
        if (offlineTimeout) clearTimeout(offlineTimeout);
        if (docSnap.exists()) {
          baseUserData = docSnap.data();

          const isValid = checkWithdrawalAndSingleSession(baseUserData);
          if (!isValid) return;

          const updated = handleTokenRefreshOnChange(
            currentUser,
            baseUserData,
            prevRole,
            prevPermLevel
          );
          prevRole = updated.role;
          prevPermLevel = updated.permLevel;

          if (baseUserData.company_code) {
            if (
              unsubscribeCompany &&
              previousCompanyCode !== baseUserData.company_code
            ) {
              unsubscribeCompany();
              unsubscribeCompany = null;
            }
            if (!unsubscribeCompany) {
              previousCompanyCode = baseUserData.company_code;
              unsubscribeCompany = onSnapshot(
                doc(db, "Companies", baseUserData.company_code),
                (compSnap) => {
                  companyDataCache = compSnap.exists() ? compSnap.data() : null;
                  updateAppUser();
                  setLoading(false);
                },
                (compErr) => {
                  console.warn("Company doc fetch error (offline):", compErr);
                  updateAppUser();
                  setLoading(false);
                }
              );
            } else {
              updateAppUser();
            }
          } else {
            if (unsubscribeCompany) {
              unsubscribeCompany();
              unsubscribeCompany = null;
              previousCompanyCode = null;
            }
            updateAppUser();
            setLoading(false);
          }
        } else {
          baseUserData = null;
          updateAppUser();
          setLoading(false);
        }
      },
      (userErr) => {
        console.warn("User doc fetch error (offline):", userErr);
        if (offlineTimeout) clearTimeout(offlineTimeout);

        if (typeof window !== "undefined") {
          const cached = localStorage.getItem("cachedAppUser");
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              if (parsed && parsed.uid === currentUser.uid) {
                setAppUser(parsed);
              }
            } catch (e) {}
          }
        }
        setLoading(false);
      }
    );

    return () => {
      if (offlineTimeout) clearTimeout(offlineTimeout);
      unsubscribeAdmin();
      unsubscribeAppUser();
      if (unsubscribeCompany) unsubscribeCompany();
      if (unsubscribeSecurity) unsubscribeSecurity();
    };
  }, [currentUser?.uid, currentUser, setAppUser, setLoading]);
}
