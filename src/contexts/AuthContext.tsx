"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, onIdTokenChanged, User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Package, AlertTriangle } from "lucide-react";

export type RankType = "사원" | "대리" | "과장" | "차장" | "부장" | "지점장" | "이사" | "대표";
export const RankWeight: Record<RankType, number> = {
  "사원": 1,
  "대리": 3,
  "과장": 4,
  "차장": 5,
  "부장": 6,
  "지점장": 7,
  "이사": 8,
  "대표": 99
};

export interface UserPermissions {
  // 기본 권한
  canViewClients?: boolean;
  canViewOrders?: boolean;       // 발주 신청함 접근
  canApproveOrders?: boolean;    // 발주 결재함 접근 (신규)
  canViewTransactions?: boolean;
  // ERP 권한 (읽기)
  canViewFinance?: boolean;
  canViewSales?: boolean;
  canViewProduction?: boolean;
  canViewHR?: boolean;
  canViewApproval?: boolean;
  // ERP 권한 (쓰기/수정) - 신규
  canWriteFinance?: boolean;
  canWriteSales?: boolean;
  canWriteProduction?: boolean;
  // 특별 권한
  canViewAllPayroll?: boolean;   // 전체 급여 열람 (대표 전용)
  payrollAlertEnabled?: boolean; // 급여명세 알림 수신 (신규)
  canViewAllBranches?: boolean;  // 전 지점 데이터 조회 (본사 전용)
  canManageWarehouse?: boolean;  // 창고 개설 및 수정 (본사/지점장 등은 기본, 외엔 권한 부여)
  canViewWarehouse?: boolean;
  receiveStockAlerts?: boolean;  // 재고 부족 알림 메일 수신
  canManageSettings?: boolean;
}

export interface AppUser {
  uid: string;
  email: string;
  company_code: string | null;
  company_name: string | null;
  role: "master" | "staff" | "personal" | "admin" | null;
  user_name: string;
  rank?: RankType | null;
  branch?: string | null;
  permission_level?: number;
  planType?: 'PERSONAL' | 'COMPANY_5' | 'COMPANY_10' | 'COMPANY_15' | 'COMPANY_UNLIMITED' | null;
  isProOrAbove?: boolean;
  subscriptionStatus?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'CANCELED' | null;
  subscription_end_date?: any; // Firestore Timestamp
  billingCycle?: 'MONTHLY' | null;
  maxStaff?: number;
  maxLists?: number;
  is_blocked?: boolean;
  custom_permissions?: UserPermissions;
  is_approved?: boolean;
  activeModules?: Record<string, { status: 'ACTIVE' | 'EXPIRED' | 'INACTIVE' | 'TRIAL', expiresAt?: any }>;
  serviceCredits?: number;
  ai_token_balance?: number;
  companyDefaultWriteRank?: number;
}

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
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentViewBranchId, setCurrentViewBranchId] = useState<string | null>(null);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const router = useRouter();
  const pathname = usePathname();

  // Save appUser to localStorage on change
  useEffect(() => {
    if (appUser) {
      localStorage.setItem("cachedAppUser", JSON.stringify(appUser));
    }
  }, [appUser]);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    
    // 점검 모드 실시간 감지
    const unsubscribeMaintenance = onSnapshot(doc(db, "system_config", "maintenance"), (docSnap) => {
      if (docSnap.exists()) {
        setIsMaintenance(docSnap.data().is_active || false);
        setMaintenanceMsg(docSnap.data().message || '');
      } else {
        setIsMaintenance(false);
        setMaintenanceMsg('');
      }
    }, (error) => {
      console.warn(" 점검 모드 실시간 감지 오류 (오프라인 상태일 수 있음):", error);
    });
    
    let offlineTimeout: NodeJS.Timeout | null = null;

    const unsubscribeAuth = onIdTokenChanged(auth, (user) => {
      setCurrentUser(user);
      
      if (user) {
        setLoading(true);
        // Sync Firebase ID Token with BFF HttpOnly Cookie
        user.getIdToken().then(token => {
          fetch("/api/auth/session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token })
          }).catch(console.error);
        });
        let isAdminFlag = false;
        let baseUserData: any = null;
        let companyDataCache: any = null;

        // 오프라인 대비 백업 타임아웃 세팅 (2초 내에 Firestore가 응답하지 않으면 로컬 캐시 사용)
        offlineTimeout = setTimeout(() => {
          if (typeof window !== "undefined") {
            const cached = localStorage.getItem("cachedAppUser");
            if (cached) {
              try {
                const parsed = JSON.parse(cached);
                // 현재 접속 유저와 캐시된 유저의 uid가 같을 때만 적용
                if (parsed && parsed.uid === user.uid) {
                  setAppUser(parsed);
                  setLoading(false);
                  console.log("오프라인 상태: 로컬 캐시된 회원 정보로 앱을 실행합니다.");
                }
              } catch (e) {
                console.error("로컬 회원정보 캐시 파싱 실패:", e);
              }
            }
          }
        }, 2000);

        const updateAppUser = () => {
          if (!baseUserData && !isAdminFlag) {
             setAppUser(null);
             return;
          }
          
          if (baseUserData) {
            // Apply real-time company plan updates to local state
            if (companyDataCache) {
              baseUserData.planType = companyDataCache.planType;
              baseUserData.subscriptionStatus = companyDataCache.subscriptionStatus;
              baseUserData.subscription_end_date = companyDataCache.subscription_end_date;
              baseUserData.maxStaff = companyDataCache.maxStaff;
              baseUserData.maxLists = companyDataCache.maxLists;
              baseUserData.activeModules = companyDataCache.activeModules;
              baseUserData.serviceCredits = companyDataCache.serviceCredits ?? baseUserData.serviceCredits;
              baseUserData.ai_token_balance = companyDataCache.ai_token_balance ?? baseUserData.ai_token_balance;
            }

            // Expiration check logic
            if (baseUserData.subscription_end_date) {
              const now = new Date();
              const expireDate = baseUserData.subscription_end_date.toDate ? baseUserData.subscription_end_date.toDate() : new Date(baseUserData.subscription_end_date.seconds ? baseUserData.subscription_end_date.seconds * 1000 : baseUserData.subscription_end_date);
              
              if (now > expireDate && baseUserData.subscriptionStatus !== 'FREE') {
                baseUserData.subscriptionStatus = 'EXPIRED';
                baseUserData.planType = 'FREE';
              }
            }

            setAppUser({
              uid: user.uid,
              email: baseUserData.email || user.email,
              company_code: baseUserData.company_code || null,
              company_name: baseUserData.company_name || null,
              role: isAdminFlag ? "admin" : (baseUserData.role || null),
              user_name: baseUserData.user_name || "Unknown",
              rank: baseUserData.role === "master" ? "대표" : (baseUserData.rank || "사원"),
              permission_level: baseUserData.permission_level || (baseUserData.role === "master" || baseUserData.rank === "대표" ? 99 : 1),
              planType: baseUserData.planType || null,
              isProOrAbove: ['COMPANY_10', 'COMPANY_15', 'COMPANY_UNLIMITED'].includes(baseUserData.planType) || baseUserData.role === 'master' || baseUserData.planType === 'CUSTOM_MODULES',
              subscriptionStatus: baseUserData.subscriptionStatus || null,
              subscription_end_date: baseUserData.subscription_end_date || null,
              activeModules: baseUserData.activeModules || null,
              billingCycle: baseUserData.billingCycle || null,
              maxStaff: baseUserData.maxStaff || 0,
              maxLists: baseUserData.maxLists || 0,
              serviceCredits: Number(baseUserData.serviceCredits || 0),
              ai_token_balance: Number(baseUserData.ai_token_balance ?? 10000),
              is_blocked: baseUserData.is_blocked || false,
              is_approved: baseUserData.is_approved !== false,
              custom_permissions: baseUserData.custom_permissions || null,
              companyDefaultWriteRank: companyDataCache?.permissionSettings?.defaultWriteRankLevel ?? 4,
            });
          } else if (isAdminFlag) {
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
              isProOrAbove: true,
              subscriptionStatus: "ACTIVE",
              activeModules: {
                'core': { status: 'ACTIVE' },
                'finance': { status: 'ACTIVE' },
                'sales': { status: 'ACTIVE' },
                'production': { status: 'ACTIVE' },
                'hr': { status: 'ACTIVE' },
                'approval': { status: 'ACTIVE' }
              },
              maxStaff: 9999,
              maxLists: 9999,
              serviceCredits: 999999,
              ai_token_balance: 999999,
              is_blocked: false,
              is_approved: true,
              custom_permissions: null,
              companyDefaultWriteRank: 1, // 마스터는 가장 낮은 기준치
            });
          }
        };

        const unsubscribeAdmin = onSnapshot(doc(db, "Admins", user.uid), (docSnap) => {
           isAdminFlag = docSnap.exists();
           if (isAdminFlag) {
             toast.error("관리자 권한은 일반 사용자 웹앱에 접근할 수 없습니다.");
             signOut(auth);
           } else {
             updateAppUser();
           }
        }, (error) => {
           console.warn("Admins snapshot error (offline):", error);
        });

        let unsubscribeCompany: (() => void) | null = null;

        let prevRole: string | undefined = undefined;
        let prevPermLevel: number | undefined = undefined;

        const unsubscribeAppUser = onSnapshot(doc(db, "Users", user.uid), (docSnap) => {
          if (offlineTimeout) clearTimeout(offlineTimeout);
          if (docSnap.exists()) {
            baseUserData = docSnap.data();
            
            if (baseUserData && baseUserData.is_withdrawn === true) {
              signOut(auth).then(() => {
                toast.error("탈퇴 처리된 계정입니다. 고객센터로 문의해 주세요.");
                window.location.href = "/login";
              });
              return;
            }
            
            // Check for stale token condition
            const currentRole = baseUserData?.role;
            const currentPermLevel = baseUserData?.permission_level;
            
            if (prevRole !== undefined && prevPermLevel !== undefined) {
              if (prevRole !== currentRole || prevPermLevel !== currentPermLevel) {
                console.log("권한 변경 감지. 토큰 강제 갱신(Force Refresh) 실행...");
                user.getIdToken(true).catch(console.error);
              }
            }
            
            prevRole = currentRole;
            prevPermLevel = currentPermLevel;
            
            // Concurrent Login Check
            if (typeof window !== "undefined") {
              const localSessionId = localStorage.getItem("sessionId");
              const isLoggingIn = sessionStorage.getItem("isLoggingIn");
              const loginTimestampStr = sessionStorage.getItem("loginTimestamp");
              const isRecentlyLoggedIn = loginTimestampStr && (Date.now() - parseInt(loginTimestampStr) < 5000);
              
              if (!isLoggingIn && !isRecentlyLoggedIn && baseUserData.sessionId && baseUserData.sessionId !== localSessionId) {
                signOut(auth).then(() => {
                  toast.error("다른 기기에서 로그인하여 자동으로 로그아웃되었습니다.");
                  window.location.href = "/login";
                });
                return;
              }
            }

            // If user has a company code, subscribe to Companies doc
            if (baseUserData.company_code) {
               if (!unsubscribeCompany) {
                 unsubscribeCompany = onSnapshot(doc(db, "Companies", baseUserData.company_code), (compSnap) => {
                   if (compSnap.exists()) {
                     companyDataCache = compSnap.data();
                   } else {
                     companyDataCache = null;
                   }
                   updateAppUser();
                   setLoading(false);
                 }, (compErr) => {
                   console.warn("Company doc fetch error (offline):", compErr);
                   updateAppUser();
                   setLoading(false);
                 });
               } else {
                 // Trigger update if Users doc changed but Company subscription is already active
                 updateAppUser();
               }
            } else {
               updateAppUser();
               setLoading(false);
            }
          } else {
            baseUserData = null;
            updateAppUser();
            setLoading(false);
          }
        }, (userErr) => {
          console.warn("User doc fetch error (offline):", userErr);
          if (offlineTimeout) clearTimeout(offlineTimeout);
          
          // 오프라인일 때 에러 콜백으로 떨어지면 로컬 스토리지에 있는 데이터를 복원 시도
          if (typeof window !== "undefined") {
            const cached = localStorage.getItem("cachedAppUser");
            if (cached) {
              try {
                const parsed = JSON.parse(cached);
                if (parsed && parsed.uid === user.uid) {
                  setAppUser(parsed);
                }
              } catch (e) {}
            }
          }
          setLoading(false);
        });

        return () => {
          if (offlineTimeout) clearTimeout(offlineTimeout);
          unsubscribeAdmin();
          unsubscribeAppUser();
          if (unsubscribeCompany) unsubscribeCompany();
        };
      } else {
        if (offlineTimeout) clearTimeout(offlineTimeout);
        setAppUser(null);
        setLoading(false);
        // Clear BFF HttpOnly session cookie
        fetch("/api/auth/session", { method: "DELETE" }).catch(console.error);
      }
    });

    return () => {
      if (offlineTimeout) clearTimeout(offlineTimeout);
      unsubscribeAuth();
      unsubscribeMaintenance();
    };
  }, []);

  // Route protection
  useEffect(() => {
    if (!loading) {
      // Strip language prefix (e.g., /ko, /en) for route matching
      let cleanPath = pathname || '/';
      const langMatch = cleanPath.match(/^\/([a-z]{2})(?:\/|$)/);
      const langPrefix = langMatch ? `/${langMatch[1]}` : '';
      if (langMatch) {
        cleanPath = cleanPath.replace(new RegExp(`^/${langMatch[1]}`), '') || '/';
      }

      const isAuthRoute = cleanPath === "/login" || cleanPath === "/register" || cleanPath === "/register-staff" || cleanPath === "/register-personal" || cleanPath === "/forgot-password" || cleanPath === "/signup";
      const isJoinRoute = cleanPath === "/join-company";
      const isVerifyRoute = cleanPath === "/verify-email";
      const isPublicRoute = cleanPath === "/" || cleanPath === "/terms" || cleanPath === "/privacy" || cleanPath === "/refund" || cleanPath === "/pricing" || cleanPath === "/hero-test" || cleanPath.startsWith("/apply");
      
      const isPendingRoute = cleanPath === "/pending-approval";
      
      // Not logged in -> go to login
      if (!currentUser && !isAuthRoute && !isPublicRoute && !isPendingRoute) {
        router.push(`${langPrefix}/login`);
        return;
      }
      
      // Logged in
      if (currentUser && appUser) {
        // 만약 어드민 권한(role === 'admin')이 있다면 고객용 사이트 진입을 차단하고 로그아웃
        if (appUser.role === "admin") {
          signOut(auth).then(() => {
            toast.error("관리자 계정은 일반 사용자 웹앱에 접근할 수 없습니다.");
            window.location.href = "/login";
          });
          return;
        }

        // Staff approval check
        if (appUser.role === "staff" && appUser.is_approved === false) {
          if (!isPendingRoute) {
            router.push("/pending-approval");
          }
          return;
        }

        // If approved staff or other roles on pending route -> redirect to dashboard
        if ((appUser.role !== "staff" || appUser.is_approved !== false) && isPendingRoute) {
          router.push("/dashboard");
          return;
        }

        // Email Verification Check
        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.push("/verify-email");
          }
          return;
        }

        // If email verified, but trying to access verify page -> redirect to dashboard
        if (currentUser.emailVerified && isVerifyRoute) {
          router.push("/dashboard");
          return;
        }

        // Any user without company_code -> must go to /join-company
        if (!appUser.company_code) {
          if (!isJoinRoute) {
            router.push("/join-company");
          }
          return;
        }

        // Admin User handled at auth state change

        // Has company_code -> cannot stay on auth routes, join route, or landing page (/)
        if (isAuthRoute || isJoinRoute || pathname === "/") {
          router.push("/dashboard");
          return;
        }
      } else if (currentUser && !appUser) {
        // Logged in but appUser not loaded/exists
        
        // If we are actively registering, do NOT redirect. Let the registration page finish its flow.
        if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
           return;
        }

        // Email Verification Check FIRST
        if (!currentUser.emailVerified) {
          if (!isVerifyRoute) {
            router.push("/verify-email");
          }
          return;
        }

        // If email is verified, but they still have no appUser doc,
        // they need to join a company (or create personal workspace)
        if (!isJoinRoute) {
           router.push("/join-company");
        }
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);

  return (
    <AuthContext.Provider value={{ currentUser, appUser, loading, isLoading: loading, currentViewBranchId, setCurrentViewBranchId }}>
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
