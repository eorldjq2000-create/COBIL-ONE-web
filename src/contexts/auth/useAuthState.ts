import { useState, useEffect, useRef } from "react";
import { User, onIdTokenChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { AppUser } from "./types";
import { syncUserSession, clearUserSession } from "./authSessionSync";
import { useUserDocSubscription } from "./useUserDocSubscription";
import { shouldSignOutInternalSession, portalLoginPath } from "@/lib/portal/portalRouteGuard.logic";

export function useAuthState() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const isInitialAuth = useRef(true);
  const isSyncingRef = useRef(false);

  // Save appUser to localStorage on change
  useEffect(() => {
    if (appUser) {
      localStorage.setItem("cachedAppUser", JSON.stringify(appUser));
    }
  }, [appUser]);

  // [Auth 전용 useEffect]
  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    const unsubscribeAuth = onIdTokenChanged(auth, async (user) => {
      console.log('[AUTH_STATE] onIdTokenChanged', { hasUser: !!user, uid: user?.uid, isInitialAuth: isInitialAuth.current });

      if (user) {
        try {
          const tokenResult = await user.getIdTokenResult();
          if (shouldSignOutInternalSession(tokenResult.claims)) {
            await signOut(auth);
            if (typeof window !== "undefined") {
              window.location.replace(portalLoginPath(location.pathname));
            }
            return;
          }
        } catch (e) {
          console.error('[AUTH_STATE] portal claim check error', e);
        }
      }

      setCurrentUser(user);

      if (user) {
        if (isInitialAuth.current) {
          setLoading(true);
          isInitialAuth.current = false;
        }

        // 중복 syncSession 연쇄 호출 방지 (Debounce / Ref Guard)
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;

        syncUserSession(user).finally(() => {
          isSyncingRef.current = false;
        });
      } else {
        if (typeof window !== "undefined") {
          Object.keys(localStorage)
            .filter((k) => k.startsWith("mfa_verified_"))
            .forEach((k) => localStorage.removeItem(k));
        }
        setAppUser(null);
        setLoading(false);
        isInitialAuth.current = true;
        isSyncingRef.current = false;
        clearUserSession();
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // [Firestore 구독 전용 hook]
  useUserDocSubscription({
    currentUser,
    setAppUser,
    setLoading,
  });

  return { currentUser, appUser, loading };
}
