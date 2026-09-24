import { User, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { toast } from "sonner";

/**
 * Validates whether user is withdrawn or logged in from another device.
 * Returns false if session is terminated (signed out), true otherwise.
 */
export function checkWithdrawalAndSingleSession(baseUserData: any): boolean {
  if (baseUserData && (baseUserData.is_withdrawn === true || baseUserData.status === "WITHDRAWN")) {
    signOut(auth).then(() => {
      toast.error("탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요.");
      window.location.href = "/login";
    });
    return false;
  }

  if (typeof window !== "undefined") {
    const localSessionId = localStorage.getItem("sessionId");
    const isLoggingIn = sessionStorage.getItem("isLoggingIn");
    const loginTimestampStr = sessionStorage.getItem("loginTimestamp");
    const isRecentlyLoggedIn =
      loginTimestampStr && Date.now() - parseInt(loginTimestampStr) < 5000;

    if (
      !isLoggingIn &&
      !isRecentlyLoggedIn &&
      baseUserData?.sessionId &&
      baseUserData.sessionId !== localSessionId
    ) {
      signOut(auth).then(() => {
        toast.error("다른 기기에서 로그인하여 자동으로 로그아웃되었습니다.");
        window.location.href = "/login";
      });
      return false;
    }
  }

  return true;
}

/**
 * Refreshes auth token if user's role or permission level changed.
 */
export function handleTokenRefreshOnChange(
  currentUser: User,
  baseUserData: any,
  prevRole: string | undefined,
  prevPermLevel: number | undefined
): { role: string | undefined; permLevel: number | undefined } {
  const currentRole = baseUserData?.role;
  const currentPermLevel = baseUserData?.permission_level;

  if (prevRole !== undefined && prevPermLevel !== undefined) {
    if (prevRole !== currentRole || prevPermLevel !== currentPermLevel) {
      currentUser.getIdToken(true).catch(console.error);
    }
  }

  return { role: currentRole, permLevel: currentPermLevel };
}
