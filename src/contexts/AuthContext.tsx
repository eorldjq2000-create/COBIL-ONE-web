"use client";

import { createContext, useContext, useState, useEffect, useMemo } from "react";
import { User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import MfaSetupModal from "@/components/settings/MfaSetupModal";
import { isMfaMandatory, isMfaMandatoryForPii } from "@/lib/mfaPolicy";
import { hasPermission } from "@/utils/permissions/clientPermissions";
import { AppUser, RankType, RankWeight, UserPermissions } from "./auth/types";
import { useAuthState } from "./auth/useAuthState";
import { useRouteProtection } from "./auth/useRouteProtection";
import { usePathname } from "next/navigation";
import { Package, AlertTriangle } from "lucide-react";
import { useBranchSwitchTransition } from "@/hooks/useBranchSwitchTransition";
import { isPortalPagePath, isPortalApiUrl } from "@/lib/portal/portalRouteGuard.logic";

export type { RankType, UserPermissions, AppUser };
export { RankWeight };

interface AuthContextType {
  currentUser: User | null;
  appUser: AppUser | null;
  loading: boolean;
  currentViewBranchId: string | null;
  setCurrentViewBranchId: (branchId: string | null) => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  appUser: null,
  loading: true,
  isLoading: true,
  currentViewBranchId: null,
  setCurrentViewBranchId: () => {},
});

function isPublicPage(pathname: string | null): boolean {
  if (!pathname) return false;
  if (isPortalPagePath(pathname)) return true;
  if (pathname === '/') return true;
  if (/^\/[a-z]{2}\/?$/.test(pathname)) return true; // 언어 루트(랜딩)
  return /^\/[a-z]{2}\/(login|register|terms|privacy|forgot-password|mfa-recovery|board\/notice)(\/|$)/.test(pathname);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, appUser, loading } = useAuthState();
  const [currentViewBranchId, setCurrentViewBranchId] = useState<string | null>(null);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [forcedEnroll, setForcedEnroll] = useState(false);
  const pathname = usePathname();

  useRouteProtection(currentUser, appUser, loading);
  useBranchSwitchTransition(appUser);

  useEffect(() => {
    const unsubscribeMaintenance = onSnapshot(doc(db, "system_config", "maintenance"), (docSnap) => {
      if (docSnap.exists()) {
        setIsMaintenance(docSnap.data().is_active || false);
        setMaintenanceMsg(docSnap.data().message || '');
      } else {
        setIsMaintenance(false);
        setMaintenanceMsg('');
      }
    }, (error) => {
      console.warn("점검 모드 실시간 감지 오류:", error);
    });
    return () => unsubscribeMaintenance();
  }, []);

  useEffect(() => {
    const handler = () => setForcedEnroll(true);
    window.addEventListener('cobil:mfa-enroll-required', handler);
    return () => window.removeEventListener('cobil:mfa-enroll-required', handler);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const originalFetch = window.fetch;

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      let response = await originalFetch(input, init);
      
      const customInit = init as RequestInit & { _retry?: boolean };
      const urlStr = typeof input === 'string' ? input : (input as any)?.url || input.toString();

      // 세션 API 및 시스템 에러 로그 API는 401 재시도 대상에서 바이패스 (무한 루프 방지)
      if (isPortalApiUrl(urlStr) || urlStr.includes('/api/auth/session') || urlStr.includes('/api/auth/') || urlStr.includes('/api/system/error-logs')) {
        return response;
      }

      
      // 401 에러 발생 시 && 1회 재시도 캡(_retry) 미존재 시
      if (response.status === 401 && !customInit?._retry) {
        if (auth.currentUser) {
          try {
            // 파이어베이스 토큰 1회 강제 갱신
            const token = await auth.currentUser.getIdToken(true);
            
            // Next.js 쿠키 세션 동기화 (네트워크 단절로 누락됐을 경우 복구)
            await originalFetch("/api/auth/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ idToken: token, token })
            });

            // 원본 API 1회 재시도 (무한 루프 방지 플래그 추가)
            const newInit: RequestInit & { _retry?: boolean } = { ...init, _retry: true };
            
            // 만약 Authorization 헤더를 직접 쓰는 프론트엔드 API 호출이 있다면 새 토큰으로 교체
            if (newInit.headers) {
              const headers = new Headers(newInit.headers);
              if (headers.has('Authorization')) {
                headers.set('Authorization', `Bearer ${token}`);
              }
              newInit.headers = headers;
            }

            response = await originalFetch(input, newInit);
          } catch (error) {
            console.error("401 토큰 갱신 및 재요청 실패:", error);
          }
        }
      }
      return response;
    };

    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  const memoizedValue = useMemo(() => ({
    currentUser,
    appUser,
    loading,
    isLoading: loading,
    currentViewBranchId,
    setCurrentViewBranchId
  }), [currentUser, appUser, loading, currentViewBranchId]);

  const isMandatoryMfaRequired = currentUser && appUser && (isMfaMandatory(appUser) || isMfaMandatoryForPii((k) => hasPermission(appUser, k)));
  const isMfaEnrolled = appUser?.mfa_enabled === true;
  const needsMandatoryMfaModal = (isMandatoryMfaRequired || forcedEnroll) && !isMfaEnrolled && !isPublicPage(pathname);

  return (
    <AuthContext.Provider value={memoizedValue}>
      {loading && !appUser && !isPublicPage(pathname) ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black">
          <Package className="w-12 h-12 text-blue-500 animate-bounce mb-4" />
          <p className="text-neutral-500 font-medium animate-pulse">인증 정보를 확인 중입니다...</p>
        </div>
      ) : appUser?.is_blocked ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">계정이 정지되었습니다</h1>
          <p className="text-gray-500 dark:text-gray-400 max-w-md whitespace-pre-wrap leading-relaxed">
            관리자에 의해 계정 이용이 제한되었습니다. 관리자 또는 고객센터에 문의해 주세요.
          </p>
          <button onClick={() => auth.signOut()} className="mt-6 px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors font-medium">
            로그아웃
          </button>
        </div>
      ) : isMaintenance && appUser?.role !== 'admin' && !isPortalPagePath(pathname) && (!pathname || (!pathname.endsWith('/login') && pathname !== '/' && !/^\/[a-z]{2}(\/)?$/.test(pathname))) ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">서버 점검 중입니다</h1>
          <p className="text-gray-500 dark:text-gray-400 max-w-md whitespace-pre-wrap leading-relaxed">
            {maintenanceMsg || "현재 시스템 안정화 및 업데이트를 위해 긴급 점검을 진행하고 있습니다.\n이용에 불편을 드려 죄송합니다. 잠시 후 다시 시도해 주세요."}
          </p>
        </div>
      ) : (
        <>
          {children}
          <MfaSetupModal isOpen={Boolean(needsMandatoryMfaModal)} isMandatory={true} />
        </>
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
