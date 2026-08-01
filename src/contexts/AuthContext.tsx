"use client";

import { createContext, useContext, useState, useEffect } from "react";
import { User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { AppUser, RankType, RankWeight, UserPermissions } from "./auth/types";
import { useAuthState } from "./auth/useAuthState";
import { useRouteProtection } from "./auth/useRouteProtection";
import { usePathname } from "next/navigation";
import { Package, AlertTriangle } from "lucide-react";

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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, appUser, loading } = useAuthState();
  const [currentViewBranchId, setCurrentViewBranchId] = useState<string | null>(null);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const pathname = usePathname();

  useRouteProtection(currentUser, appUser, loading);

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

  return (
    <AuthContext.Provider value={{ currentUser, appUser, loading, isLoading: loading, currentViewBranchId, setCurrentViewBranchId }}>
      {loading && !appUser ? (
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
      ) : isMaintenance && appUser?.role !== 'admin' && (!pathname || (!pathname.endsWith('/login') && pathname !== '/' && !/^\/[a-z]{2}(\/)?$/.test(pathname))) ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">서버 점검 중입니다</h1>
          <p className="text-gray-500 dark:text-gray-400 max-w-md whitespace-pre-wrap leading-relaxed">
            {maintenanceMsg || "현재 시스템 안정화 및 업데이트를 위해 긴급 점검을 진행하고 있습니다.\n이용에 불편을 드려 죄송합니다. 잠시 후 다시 시도해 주세요."}
          </p>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
