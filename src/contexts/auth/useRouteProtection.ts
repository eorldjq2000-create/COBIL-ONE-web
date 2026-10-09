import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { User, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { AppUser } from "./types";
import { toast } from "sonner";
import { isPortalPagePath } from "@/lib/portal/portalRouteGuard.logic";

export function useRouteProtection(currentUser: User | null, appUser: AppUser | null, loading: boolean) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading) {
      // 로그인 진행 중일 때는 useLoginFlow가 전권을 가지고 리다이렉트하므로 라우트 가드가 선제 개입하여 충돌(더블클릭 버그)을 일으키지 않도록 방어
      if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
        return;
      }

      if (isPortalPagePath(pathname)) return;

      let cleanPath = pathname || '/';
      const langMatch = cleanPath.match(/^\/([a-z]{2})(?:\/|$)/);
      const safeLang = langMatch ? langMatch[1] : 'ko';
      const langPrefix = `/${safeLang}`;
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
        router.replace(`${langPrefix}/login`);
        return;
      }
      
      if (currentUser && appUser) {
        if (appUser.role === "admin") {
          signOut(auth).then(() => {
            toast.error("관리자 계정은 일반 사용자 웹앱에 접근할 수 없습니다.");
            window.location.href = `${langPrefix}/login`;
          });
          return;
        }

        if (appUser.role === "staff" && appUser.is_approved === false) {
          if (!isPendingRoute) {
            router.replace(`${langPrefix}/pending-approval`);
          }
          return;
        }

        if ((appUser.role !== "staff" || appUser.is_approved !== false) && isPendingRoute) {
          router.replace(`${langPrefix}/dashboard`);
          return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.replace(`${langPrefix}/verify-email`);
          }
          return;
        }

        if (currentUser.emailVerified && isVerifyRoute) {
          router.replace(`${langPrefix}/dashboard`);
          return;
        }

        if (!appUser.company_code) {
          if (!isJoinRoute) {
            router.replace(`${langPrefix}/join-company`);
          }
          return;
        }

        const needsMfaVerification =
          appUser.mfa_enabled === true &&
          !(typeof window !== "undefined" && localStorage.getItem(`mfa_verified_${currentUser.uid}`));

        if (needsMfaVerification && !isAuthRoute && !isMfaRecoveryRoute && !isPublicRoute) {
          router.replace(`${langPrefix}/login`);
          return;
        }

        if (!isMfaRecoveryRoute && !needsMfaVerification && (isAuthRoute || isJoinRoute || pathname === "/")) {
          router.replace(`${langPrefix}/dashboard`);
          return;
        }
      } else if (currentUser && !appUser) {
        if (isMfaRecoveryRoute) {
          return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.replace(`${langPrefix}/verify-email`);
          }
          return;
        }

        if (!isJoinRoute) {
          router.replace(`${langPrefix}/join-company`);
        }
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);
}
