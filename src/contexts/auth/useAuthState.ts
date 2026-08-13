import { useState, useEffect, useRef } from "react";
import { User, onIdTokenChanged, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { AppUser } from "./types";
import { toast } from "sonner";

export function useAuthState() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const isInitialAuth = useRef(true);

  // Save appUser to localStorage on change
  useEffect(() => {
    if (appUser) {
      localStorage.setItem("cachedAppUser", JSON.stringify(appUser));
    }
  }, [appUser]);

  const isSyncingRef = useRef(false);

  // [Auth 전용 useEffect]
  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribeAuth = onIdTokenChanged(auth, (user) => {
      setCurrentUser(user);
      
      if (user) {
        if (isInitialAuth.current) {
          setLoading(true);
          isInitialAuth.current = false;
        }
        
        // 중복 syncSession 연쇄 호출 방지 (Debounce / Ref Guard)
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;

        const syncSession = async (retry = false) => {
          try {
            const token = await user.getIdToken(retry);
            
            // 1. 백엔드 cobil_auth_token 쿠키 동기화
            fetch("/api/auth/set-token-cookie", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token })
            }).catch(() => {});

            // 3. 세션 API 호출
            const res = await fetch("/api/auth/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ idToken: token, token })
            });

            if (res.status === 401 && !retry) {
              await syncSession(true);
            }
          } catch (err) {
            console.warn("Session sync fallback notice (Client Auth active):", err);
          } finally {
            isSyncingRef.current = false;
          }
        };

        syncSession();
      } else {
        setAppUser(null);
        setLoading(false);
        isInitialAuth.current = true;
        isSyncingRef.current = false;

        if (typeof window !== "undefined") {
          localStorage.removeItem("cachedAppUser");
        }

        fetch("/api/auth/session", { method: "DELETE" }).catch((err) => console.error("Session delete error:", err));
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // [Firestore 구독 전용 useEffect]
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

    unsubscribeSecurity = onSnapshot(doc(db, "Users", currentUser.uid, "Private", "security"), (secSnap) => {
      hasPinSetFlag = secSnap.exists() && !!secSnap.data()?.pin_hash;
      updateAppUser();
    }, (secErr) => {
      console.warn("Security doc fetch error (offline):", secErr);
    });

    const updateAppUser = () => {
      if (!baseUserData && !isAdminFlag) {
         setAppUser(null);
         return;
      }
      
      if (baseUserData) {
        if (companyDataCache) {
          baseUserData.planType = companyDataCache.planType;
          baseUserData.subscriptionStatus = companyDataCache.subscriptionStatus;
          baseUserData.subscription_end_date = companyDataCache.subscription_end_date;
          baseUserData.maxStaff = companyDataCache.maxStaff;
          baseUserData.maxLists = companyDataCache.maxLists;
          baseUserData.activeModules = companyDataCache.activeModules;
          baseUserData.company_name = companyDataCache.company_name || companyDataCache.companyName || companyDataCache.name || baseUserData.company_name;
          baseUserData.serviceCredits = companyDataCache.serviceCredits ?? baseUserData.serviceCredits;
          baseUserData.ai_token_balance = companyDataCache.ai_token_balance ?? baseUserData.ai_token_balance;
        }

        if (baseUserData.subscription_end_date) {
          const now = new Date();
          const expireDate = baseUserData.subscription_end_date.toDate ? baseUserData.subscription_end_date.toDate() : new Date(baseUserData.subscription_end_date.seconds ? baseUserData.subscription_end_date.seconds * 1000 : baseUserData.subscription_end_date);
          
          if (now > expireDate && baseUserData.subscriptionStatus !== 'FREE') {
            baseUserData.subscriptionStatus = 'EXPIRED';
            baseUserData.planType = 'FREE';
          }
        }

        setAppUser({
          uid: currentUser.uid,
          email: baseUserData.email || currentUser.email,
          company_code: baseUserData.company_code || null,
          company_name: baseUserData.company_name || null,
          role: isAdminFlag ? "admin" : (baseUserData.role || null),
          user_name: baseUserData.user_name || "Unknown",
          rank: baseUserData.role === "master" ? "대표" : (baseUserData.rank || "사원"),
          permission_level: baseUserData.permission_level || (baseUserData.role === "master" || baseUserData.rank === "대표" ? 99 : 10),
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
          hasPinSet: hasPinSetFlag,
          employee_id: baseUserData.employee_id || undefined,
          custom_permissions: baseUserData.custom_permissions || null,
          companyDefaultWriteRank: companyDataCache?.permissionSettings?.defaultWriteRankLevel ?? 4,
        });
      } else if (isAdminFlag) {
         setAppUser({
          uid: currentUser.uid,
          email: currentUser.email || "",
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
          companyDefaultWriteRank: 1, 
        });
      }
    };

    const unsubscribeAdmin = onSnapshot(doc(db, "Admins", currentUser.uid), (docSnap) => {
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

    let prevRole: string | undefined = undefined;
    let prevPermLevel: number | undefined = undefined;

    const unsubscribeAppUser = onSnapshot(doc(db, "Users", currentUser.uid), (docSnap) => {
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
        
        const currentRole = baseUserData?.role;
        const currentPermLevel = baseUserData?.permission_level;
        
        if (prevRole !== undefined && prevPermLevel !== undefined) {
          if (prevRole !== currentRole || prevPermLevel !== currentPermLevel) {
            currentUser.getIdToken(true).catch(console.error);
          }
        }
        
        prevRole = currentRole;
        prevPermLevel = currentPermLevel;
        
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

        if (baseUserData.company_code) {
           if (unsubscribeCompany && previousCompanyCode !== baseUserData.company_code) {
             unsubscribeCompany();
             unsubscribeCompany = null;
           }
           if (!unsubscribeCompany) {
             previousCompanyCode = baseUserData.company_code;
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
    }, (userErr) => {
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
    });

    return () => {
      if (offlineTimeout) clearTimeout(offlineTimeout);
      unsubscribeAdmin();
      unsubscribeAppUser();
      if (unsubscribeCompany) unsubscribeCompany();
      if (unsubscribeSecurity) unsubscribeSecurity();
    };
  }, [currentUser?.uid]);

  return { currentUser, appUser, loading };
}
