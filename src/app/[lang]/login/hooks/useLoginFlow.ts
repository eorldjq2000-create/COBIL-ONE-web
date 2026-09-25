"use client";

import { useState, useEffect } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";

export const MFA_PENDING_STORAGE_KEY = "mfa_pending_state";

export interface MfaPendingState {
  isMfaOpen: boolean;
  pendingTargetPath: string;
  email?: string;
}

export function saveMfaPendingState(state: MfaPendingState | null, storage?: Pick<Storage, 'setItem' | 'removeItem'>) {
  const store = storage || (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return;
  if (!state?.isMfaOpen) store.removeItem(MFA_PENDING_STORAGE_KEY);
  else store.setItem(MFA_PENDING_STORAGE_KEY, JSON.stringify(state));
}

export function loadMfaPendingState(storage?: Pick<Storage, 'getItem'>): MfaPendingState | null {
  const store = storage || (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(MFA_PENDING_STORAGE_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return (p && typeof p.isMfaOpen === 'boolean' && typeof p.pendingTargetPath === 'string') ? p : null;
  } catch { return null; }
}

export function useLoginFlow() {
  const { lang, t } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState(() => (typeof window !== "undefined" ? loadMfaPendingState()?.email || "" : ""));
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [isMfaOpen, setIsMfaOpen] = useState(() => (typeof window !== "undefined" ? !!loadMfaPendingState()?.isMfaOpen : false));
  const [pendingTargetPath, setPendingTargetPath] = useState(() => (typeof window !== "undefined" ? loadMfaPendingState()?.pendingTargetPath || "" : ""));

  useEffect(() => {
    const saved = loadMfaPendingState();
    if (saved?.isMfaOpen) {
      setIsMfaOpen(true);
      setPendingTargetPath(saved.pendingTargetPath);
      if (saved.email) setEmail(saved.email);
    }
  }, []);

  const getDefPath = (target?: string) => {
    if (target) return target;
    const isMobile = typeof window !== "undefined" && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
    return isMobile ? `/${getRouteLocale(lang)}/mobile/dashboard` : `/${getRouteLocale(lang)}/dashboard`;
  };

  const handleMfaSuccess = () => {
    setIsMfaOpen(false);
    saveMfaPendingState(null);
    sessionStorage.removeItem("isLoggingIn");
    toast.success(t("로그인되었습니다."));
    router.push(getDefPath(pendingTargetPath));
  };

  const handleMfaCancel = async () => {
    setIsMfaOpen(false);
    setPendingTargetPath("");
    saveMfaPendingState(null);
    sessionStorage.removeItem("isLoggingIn");
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
    } catch (e) {
      console.error("세션 삭제 실패:", e);
    }
    await auth.signOut();
    toast.info(t("2차인증이 취소되었습니다."));
  };

  const processPostLogin = async (userCredential: any) => {
    setLoading(true);
    try {
      try {
        const token = await userCredential.user.getIdToken();
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token, token }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          setLoading(false);
          return;
        }
      } catch (e) {
        console.error("서버 세션 생성 실패:", e);
        toast.error(t("서버와 통신 중 오류가 발생했습니다. 다시 시도해주세요."));
        sessionStorage.removeItem("isLoggingIn");
        await auth.signOut();
        setLoading(false);
        return;
      }

      try {
        const isMobile = typeof window !== "undefined" && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
        const idToken = await userCredential.user.getIdToken();
        const res = await fetch("/api/auth/recover-account", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ email, isMobile, lang }),
        });
        const data = await res.json();
        if (data.code === "ADMIN_REDIRECT" || data.code === "USER_WITHDRAWN") {
          toast.error(data.message);
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }
        if (!data.success) {
          toast.error(data.message || t("계정 확인 실패"));
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }
        if (data.sessionId) localStorage.setItem("sessionId", data.sessionId);
        if (data.isRecovered) toast.success(t("기존 계정 권한이 성공적으로 복구되었습니다!"));

        if (data.mfa_enabled === true) {
          setPendingTargetPath(data.targetPath);
          setIsMfaOpen(true);
          saveMfaPendingState({ isMfaOpen: true, pendingTargetPath: data.targetPath, email });
          setLoading(false);
          return;
        }

        toast.success(t("로그인되었습니다."));
        saveMfaPendingState(null);
        sessionStorage.removeItem("isLoggingIn");
        router.replace(data.targetPath);
      } catch (dbError) {
        console.error("Account recovery failed during login:", dbError);
        toast.success(t("로그인되었습니다."));
        saveMfaPendingState(null);
        sessionStorage.removeItem("isLoggingIn");
        router.replace(getDefPath());
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    saveMfaPendingState(null);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    if (typeof window !== "undefined") {
      Object.keys(localStorage).filter(k => k.startsWith("mfa_verified_")).forEach(k => localStorage.removeItem(k));
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await processPostLogin(cred);
    } catch (error: any) {
      console.error("Login auth error:", error);
      saveMfaPendingState(null);
      if (["auth/user-not-found", "auth/wrong-password", "auth/invalid-credential"].includes(error.code)) {
        toast.error(t("이메일이나 비밀번호를 확인해주세요."));
      } else if (error.code === "auth/too-many-requests") {
        toast.error(t("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요."));
      } else {
        toast.error(t("로그인 처리 중 오류가 발생했습니다: ") + (error.message || t("알 수 없는 오류")));
      }
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return { email, setEmail, password, setPassword, loading, handleLogin, isMfaOpen, setIsMfaOpen, handleMfaSuccess, handleMfaCancel };
}
