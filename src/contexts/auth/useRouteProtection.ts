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
      // 로그인 진행 중일 때는 useLoginFlow가 전권을 가지고 리다이렉트하므로 라우트 가드가 선제 개입하여 충돌(더블클릭 버그)을 일으키지 않도록 방어
      if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
        return;
      }

      console.log('[ROUTE_GUARD]', { pathname, loading, hasCurrentUser: !!currentUser, hasAppUser: !!appUser, mfaEnabled: appUser?.mfa_enabled });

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
        console.log('[ROUTE_GUARD] -> /login (no currentUser)', { pathname });
        router.replace(`${langPrefix}/login`);
        return;
      }
      
      if (currentUser && appUser) {
        if (appUser.role === "admin") {
          signOut(auth).then(() => {
            toast.error("관리자 계정은 일반 사용자 웹앱에 접근할 수 없습니다.");
            console.log('[ROUTE_GUARD] -> /login (admin user signOut)', { pathname });
            window.location.href = `${langPrefix}/login`;
          });
          return;
        }

        if (appUser.role === "staff" && appUser.is_approved === false) {
          if (!isPendingRoute) {
            console.log('[ROUTE_GUARD] -> /pending-approval (staff unapproved)', { pathname });
            router.replace(`${langPrefix}/pending-approval`);
          }
          return;
        }

        if ((appUser.role !== "staff" || appUser.is_approved !== false) && isPendingRoute) {
          console.log('[ROUTE_GUARD] -> /dashboard (approved staff on pending route)', { pathname });
          router.replace(`${langPrefix}/dashboard`);
          return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            console.log('[ROUTE_GUARD] -> /verify-email (email unverified)', { pathname });
            router.replace(`${langPrefix}/verify-email`);
          }
          return;
        }

        if (currentUser.emailVerified && isVerifyRoute) {
          console.log('[ROUTE_GUARD] -> /dashboard (email verified on verify route)', { pathname });
          router.replace(`${langPrefix}/dashboard`);
          return;
        }

        if (!appUser.company_code) {
          if (!isJoinRoute) {
            console.log('[ROUTE_GUARD] -> /join-company (no company code)', { pathname });
            router.replace(`${langPrefix}/join-company`);
          }
          return;
        }

        const needsMfaVerification =
          appUser.mfa_enabled === true &&
          !(typeof window !== "undefined" && localStorage.getItem(`mfa_verified_${currentUser.uid}`));

        if (needsMfaVerification && !isAuthRoute && !isMfaRecoveryRoute && !isPublicRoute) {
          console.log('[ROUTE_GUARD] -> /login (needsMfaVerification)', { pathname, uid: currentUser.uid });
          router.replace(`${langPrefix}/login`);
          return;
        }

        if (!isMfaRecoveryRoute && !needsMfaVerification && (isAuthRoute || isJoinRoute || pathname === "/")) {
          console.log('[ROUTE_GUARD] -> /dashboard (authenticated user on auth/join/root route)', { pathname });
          router.replace(`${langPrefix}/dashboard`);
          return;
        }
      } else if (currentUser && !appUser) {
        if (isMfaRecoveryRoute) {
          return;
        }

        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            console.log('[ROUTE_GUARD] -> /verify-email (no appUser, unverified)', { pathname });
            router.replace(`${langPrefix}/verify-email`);
          }
          return;
        }

        if (!isJoinRoute) {
           console.log('[ROUTE_GUARD] -> /join-company (no appUser)', { pathname });
           router.replace(`${langPrefix}/join-company`);
        }
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);
}
