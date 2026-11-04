"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { auth, db } from "@/lib/firebase";
import { onAuthStateChanged, User, signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { AdminMfaGate } from "@/components/auth/AdminMfaGate";
import { AppUser, AuthContextType, FirestoreUserData } from "./authTypes";
import { AuthLoadingScreen, AuthBlockedScreen, AuthMaintenanceScreen } from "./AuthStatusScreens";
import { buildAppUser } from "./authHelpers";

export * from "./authTypes";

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
          if (!adminLoaded || !userLoaded) return;
          const built = buildAppUser(user, baseUserData, isAdminFlag);
          setAppUser(built);
          setLoading(false);
        };

        const unsubscribeAdmin = onSnapshot(doc(db, "Admins", user.uid), (docSnap) => {
          adminLoaded = true;
          isAdminFlag = docSnap.exists();
          updateAppUser();
        });

        const unsubscribeAppUser = onSnapshot(doc(db, "Users", user.uid), (docSnap) => {
          userLoaded = true;
          if (docSnap.exists()) {
            baseUserData = docSnap.data() as FirestoreUserData;
            if (typeof window !== "undefined") {
              const localSessionId = localStorage.getItem("sessionId");
              const isLoggingIn = sessionStorage.getItem("isLoggingIn");
              const loginTimestampStr = sessionStorage.getItem("loginTimestamp");
              const isRecentlyLoggedIn = loginTimestampStr && (Date.now() - parseInt(loginTimestampStr) < 5000);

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

  useEffect(() => {
    if (!loading) {
      const isAuthRoute = pathname === "/login" || pathname === "/forgot-password";
      if (!currentUser && !isAuthRoute) {
        router.push("/login");
        return;
      }
      if (currentUser && appUser) {
        if (appUser.role !== "admin") {
          signOut(auth).then(() => {
            toast.error("관리자(Admin) 권한이 있는 계정만 접근할 수 있습니다. 일반 유저 계정은 사용할 수 없습니다.");
            setTimeout(() => router.push("/login"), 500);
          });
          return;
        }
        if (isAuthRoute) {
          router.push("/");
          return;
        }
      } else if (currentUser && !appUser) {
        if (typeof window !== "undefined" && sessionStorage.getItem("isLoggingIn") === "true") {
          return;
        }
      }
    }
  }, [currentUser, appUser, loading, pathname, router]);

  return (
    <AuthContext.Provider value={{ currentUser, appUser, loading }}>
      {loading ? (
        <AuthLoadingScreen />
      ) : appUser?.is_blocked ? (
        <AuthBlockedScreen />
      ) : isMaintenance && appUser?.role !== 'admin' && pathname !== '/login' ? (
        <AuthMaintenanceScreen message={maintenanceMsg} />
      ) : (
        <AdminMfaGate>{children}</AdminMfaGate>
      )}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
