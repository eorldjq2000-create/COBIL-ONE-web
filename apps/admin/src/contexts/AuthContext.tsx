"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Package, AlertTriangle } from "lucide-react";
import { AdminMfaGate } from "@/components/auth/AdminMfaGate";

export type RankType = "사원" | "대리" | "과장" | "차장" | "부장" | "이사" | "대표";
export const RankWeight: Record<RankType, number> = {
  "사원": 1,
  "대리": 3,
  "과장": 4,
  "차장": 5,
  "부장": 6,
  "이사": 7,
  "대표": 99
};

export interface FirestoreTimestamp {
  seconds: number;
  nanoseconds: number;
  toDate?: () => Date;
}

export interface FirestoreUserData {
  uid?: string;
  email?: string;
  company_code?: string | null;
  company_name?: string | null;
  role?: "master" | "staff" | "personal" | "admin" | null;
  user_name?: string;
  rank?: RankType | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | 'FREE' | null;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'PENDING_CANCEL' | 'EXPIRED' | 'FREE' | null;
  subscription_end_date?: FirestoreTimestamp | Date | string | null;
  expire_date?: FirestoreTimestamp | Date | string | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
  sessionId?: string | null;
}

export interface AppUser {
  uid: string;
  email: string;
  company_code: string | null;
  company_name: string | null;
  role: "master" | "staff" | "personal" | "admin" | null;
  user_name: string;
  rank?: RankType | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | 'FREE' | null;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'PENDING_CANCEL' | 'EXPIRED' | 'FREE' | null;
  expire_date?: FirestoreTimestamp | Date | string | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
}

interface AuthContextType {
  currentUser: User | null;
  appUser: AppUser | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  appUser: null,
  loading: true,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    
    // 점검 모드 실시간 감지
    const unsubscribeMaintenance = onSnapshot(doc(db, "system_config", "maintenance"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setIsMaintenance(data.is_active || false);
        setMaintenanceMsg(data.message || '');
      } else {
        setIsMaintenance(false);
        setMaintenanceMsg('');
      }
    });
    
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      
      if (user) {
        let isAdminFlag = false;
        let baseUserData: FirestoreUserData | null = null;
        let adminLoaded = false;
        let userLoaded = false;

        const updateAppUser = () => {
          // Wait for BOTH snapshots to resolve at least once
          if (!adminLoaded || !userLoaded) return;

          if (!baseUserData && !isAdminFlag) {
             setAppUser(null);
             setLoading(false);
             return;
          }
          
          if (baseUserData) {
            let finalSubStatus = baseUserData.subscriptionStatus || null;
            let finalPlanType = baseUserData.planType;
            
            // 실시간 만료 기한 체크 (크론 잡이 돌기 전 즉각적인 권한 차단을 위해)
            if (baseUserData.subscription_end_date) {
              const now = new Date();
              const subEndDate = baseUserData.subscription_end_date;
              const expireDate = typeof subEndDate === 'object' && subEndDate !== null && 'toDate' in subEndDate && typeof subEndDate.toDate === 'function'
                ? subEndDate.toDate()
                : typeof subEndDate === 'object' && subEndDate !== null && 'seconds' in subEndDate
                ? new Date(subEndDate.seconds * 1000)
                : new Date(subEndDate as string | number | Date);
              
              if (now > expireDate && baseUserData.subscriptionStatus !== 'FREE') {
                finalSubStatus = 'EXPIRED';
                finalPlanType = 'FREE';
              }
            }

            setAppUser({
              uid: user.uid,
              email: baseUserData.email || user.email || '',
              company_code: baseUserData.company_code || null,
              company_name: baseUserData.company_name || null,
              role: isAdminFlag ? "admin" : (baseUserData.role || null),
              user_name: baseUserData.user_name || "Unknown",
              rank: baseUserData.rank || (baseUserData.role === "master" ? "대표" : "사원"),
              permission_level: baseUserData.permission_level || (baseUserData.role === "master" ? 99 : 1),
              planType: finalPlanType,
              subscriptionStatus: finalSubStatus,
              expire_date: baseUserData.expire_date || null,
              maxStaff: baseUserData.maxStaff || 0,
              maxLists: baseUserData.maxLists || 0,
              is_blocked: baseUserData.is_blocked || false,
            });
          } else if (isAdminFlag) {
             // If they are an admin but have NO base user data
             setAppUser({
              uid: user.uid,
              email: user.email || "",
              company_code: null,
              company_name: "최고 관리자",
              role: "admin",
              user_name: "관리자",
              rank: "대표",
              permission_level: 99,
              planType: "COMPANY_UNLIMITED",
              subscriptionStatus: "ACTIVE",
              expire_date: null,
              maxStaff: 9999,
              maxLists: 9999,
              is_blocked: false,
            });
          }
          setLoading(false);
        };

        const unsubscribeAdmin = onSnapshot(doc(db, "Admins", user.uid), (docSnap) => {
           adminLoaded = true;
           isAdminFlag = docSnap.exists();
           updateAppUser();
        });

        // Listen to Users collection to get realtime role/company_code updates
        // This instantly reflects "delete/revoke" actions by master
        const unsubscribeAppUser = onSnapshot(doc(db, "Users", user.uid), (docSnap) => {
          userLoaded = true;
          if (docSnap.exists()) {
            baseUserData = docSnap.data() as FirestoreUserData;
            
            // Concurrent Login Check
            if (typeof window !== "undefined") {
              const localSessionId = localStorage.getItem("sessionId");
              const isLoggingIn = sessionStorage.getItem("isLoggingIn");
              const loginTimestampStr = sessionStorage.getItem("loginTimestamp");
              const isRecentlyLoggedIn = loginTimestampStr && (Date.now() - parseInt(loginTimestampStr) < 5000);
              
              // If there's a sessionId in DB and it doesn't match our local one, and we aren't currently in the middle of logging in or just logged in
              if (!isLoggingIn && !isRecentlyLoggedIn && baseUserData.sessionId && baseUserData.sessionId !== localSessionId) {
                signOut(auth).then(() => {
                  toast.error("다른 기기에서 로그인하여 자동으로 로그아웃되었습니다.");
                  setTimeout(() => router.push("/login"), 500);
                });
                return;
              }
            }
          } else {
            baseUserData = null;
          }
          updateAppUser();
        });

        return () => {
          unsubscribeAdmin();
          unsubscribeAppUser();
        };
      } else {
        setAppUser(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      unsubscribeMaintenance();
    };
  }, [router]);

  // Route protection
  useEffect(() => {
    if (!loading) {
      const isAuthRoute = pathname === "/login" || pathname === "/forgot-password";
      
      // Not logged in -> go to login
      if (!currentUser && !isAuthRoute) {
        router.push("/login");
        return;
      }
      
      // Logged in
      if (currentUser && appUser) {
        // Non-admin user -> sign out and kick out
        if (appUser.role !== "admin") {
          signOut(auth).then(() => {
            toast.error("관리자(Admin) 권한이 있는 계정만 접근할 수 있습니다. 일반 유저 계정은 사용할 수 없습니다.");
            setTimeout(() => router.push("/login"), 500);
          });
          return;
        }

        // Admin User -> cannot stay on auth routes
        if (isAuthRoute) {
          router.push("/");
          return;
        }
      } else if (currentUser && !appUser) {
        // Logged in but appUser not loaded/exists
        if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
           return;
        }
        
        // If they still have no appUser doc, or it's being evaluated...
        // If they end up not being admin, the snapshot above will trigger and set appUser, 
        // which will then be caught by the appUser.role !== "admin" check.
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);

  return (
    <AuthContext.Provider value={{ currentUser, appUser, loading }}>
      {loading ? (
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
      ) : isMaintenance && appUser?.role !== 'admin' && pathname !== '/login' ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
          <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">서버 점검 중입니다</h1>
          <p className="text-gray-500 dark:text-gray-400 max-w-md whitespace-pre-wrap leading-relaxed">
            {maintenanceMsg || "현재 시스템 안정화 및 업데이트를 위해 긴급 점검을 진행하고 있습니다.\n이용에 불편을 드려 죄송합니다. 잠시 후 다시 시도해 주세요."}
          </p>
        </div>
      ) : (
        <AdminMfaGate>{children}</AdminMfaGate>
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
