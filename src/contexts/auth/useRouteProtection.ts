import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { User, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { AppUser } from "./types";
import { toast } from "sonner";

export function useRouteProtection(currentUser: User | null, appUser: AppUser | null, loading: boolean) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading) {
      let cleanPath = pathname || '/';
      const langMatch = cleanPath.match(/^\/([a-z]{2})(?:\/|$)/);
      const langPrefix = langMatch ? `/${langMatch[1]}` : '';
      if (langMatch) {
        cleanPath = cleanPath.replace(new RegExp(`^/${langMatch[1]}`), '') || '/';
      }

      const isAuthRoute = cleanPath === "/login" || cleanPath === "/register" || cleanPath === "/register-staff" || cleanPath === "/register-personal" || cleanPath === "/forgot-password" || cleanPath === "/signup";
      const isMfaRecoveryRoute = cleanPath === "/mfa-recovery";
      const isJoinRoute = cleanPath === "/join-company";
      const isVerifyRoute = cleanPath === "/verify-email";
      const isPublicRoute = cleanPath === "/" || cleanPath === "/terms" || cleanPath === "/privacy" || cleanPath === "/refund" || cleanPath === "/pricing" || cleanPath === "/hero-test" || cleanPath.startsWith("/apply");
      const isPendingRoute = cleanPath === "/pending-approval";
      
      if (!currentUser && !isAuthRoute && !isPublicRoute && !isPendingRoute && !isMfaRecoveryRoute) {
        router.push(`${langPrefix}/login`);
        return;
      }
      
      if (currentUser && appUser) {
        if (appUser.role === "admin") {
          signOut(auth).then(() => {
            toast.error("관리자 계정은 일반 사용자 웹앱에 접근할 수 없습니다.");
            window.location.href = "/login";
          });
          return;
        }

        if (appUser.role === "staff" && appUser.is_approved === false) {
          if (!isPendingRoute) {
            router.push("/pending-approval");
          }
          return;
        }

        if ((appUser.role !== "staff" || appUser.is_approved !== false) && isPendingRoute) {
          router.push("/dashboard");
          return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.push("/verify-email");
          }
          return;
        }

        if (currentUser.emailVerified && isVerifyRoute) {
          router.push("/dashboard");
          return;
        }

        if (!appUser.company_code) {
          if (!isJoinRoute) {
            router.push("/join-company");
          }
          return;
        }

        const needsMfaVerification =
          appUser.mfa_enabled === true &&
          !(typeof window !== "undefined" && localStorage.getItem(`mfa_verified_${currentUser.uid}`));

        if (needsMfaVerification && !isAuthRoute && !isMfaRecoveryRoute && !isPublicRoute) {
          router.push(`${langPrefix}/login`);
          return;
        }

        if (!isMfaRecoveryRoute && !needsMfaVerification && (isAuthRoute || isJoinRoute || pathname === "/")) {
          router.push("/dashboard");
          return;
        }
      } else if (currentUser && !appUser) {
        if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
           return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.push("/verify-email");
          }
          return;
        }

        if (!isJoinRoute) {
           router.push("/join-company");
        }
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);
}
