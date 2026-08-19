"use client";

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";

export function useLoginFlow() {
  const { lang, t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [isMfaOpen, setIsMfaOpen] = useState(false);
  const [pendingTargetPath, setPendingTargetPath] = useState<string>("");
  const router = useRouter();

  const handleMfaSuccess = () => {
    setIsMfaOpen(false);
    sessionStorage.removeItem("isLoggingIn");
    toast.success(t("로그인되었습니다."));
    if (pendingTargetPath) {
      router.push(pendingTargetPath);
    } else {
      const isMobileDevice =
        typeof window !== "undefined" &&
        (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) ||
          window.innerWidth < 768);
      router.push(
        isMobileDevice
          ? `/${getRouteLocale(lang)}/mobile/dashboard`
          : `/${getRouteLocale(lang)}/dashboard`
      );
    }
  };

  const handleMfaCancel = async () => {
    setIsMfaOpen(false);
    setPendingTargetPath("");
    sessionStorage.removeItem("isLoggingIn");
    await auth.signOut();
    toast.info(t("2차인증이 취소되었습니다."));
  };

  const processPostLogin = async (userCredential: any) => {
    setLoading(true);
    try {
      // 서버사이드 쿠키 동기화 시도
      try {
        const token = await userCredential.user.getIdToken();
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token, token }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          setLoading(false);
          return;
        }
      } catch (sessionErr) {
        console.error("서버 세션 생성 실패:", sessionErr);
        toast.error(t("서버와 통신 중 오류가 발생했습니다. 다시 시도해주세요."));
        sessionStorage.removeItem("isLoggingIn");
        await auth.signOut();
        setLoading(false);
        return;
      }

      try {
        const isMobileDevice =
          typeof window !== "undefined" &&
          (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) ||
            window.innerWidth < 768);
        const idToken = await userCredential.user.getIdToken();

        const recoverRes = await fetch("/api/auth/recover-account", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            email,
            isMobile: isMobileDevice,
            lang,
          }),
        });

        const data = await recoverRes.json();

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

        if (data.sessionId) {
          localStorage.setItem("sessionId", data.sessionId);
        }

        if (data.isRecovered) {
          toast.success(t("기존 계정 권한이 성공적으로 복구되었습니다!"));
        }

        // 2차인증(MFA) 활성화 여부 확인
        if (data.mfa_enabled === true) {
          setPendingTargetPath(data.targetPath);
          setIsMfaOpen(true);
          setLoading(false);
          return;
        }

        toast.success(t("로그인되었습니다."));
        sessionStorage.removeItem("isLoggingIn");
        router.replace(data.targetPath);
      } catch (dbError) {
        console.error("Account recovery operation failed during login:", dbError);
        const isMobileDevice =
          typeof window !== "undefined" &&
          (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) ||
            window.innerWidth < 768);
        const targetPath = isMobileDevice
          ? `/${getRouteLocale(lang)}/mobile/dashboard`
          : `/${getRouteLocale(lang)}/dashboard`;
        toast.success(t("로그인되었습니다."));
        sessionStorage.removeItem("isLoggingIn");
        router.replace(targetPath);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    if (typeof window !== "undefined") {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("mfa_verified_"))
        .forEach((k) => localStorage.removeItem(k));
    }
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      await processPostLogin(userCredential);
    } catch (error: any) {
      console.error("Login auth error:", error);
      if (
        error.code === "auth/user-not-found" ||
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential"
      ) {
        toast.error(t("이메일이나 비밀번호를 확인해주세요."));
      } else if (error.code === "auth/too-many-requests") {
        toast.error(t("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요."));
      } else {
        toast.error(
          t("로그인 처리 중 오류가 발생했습니다: ") +
            (error.message || t("알 수 없는 오류"))
        );
      }
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  return {
    email,
    setEmail,
    password,
    setPassword,
    loading,
    handleLogin,
    isMfaOpen,
    setIsMfaOpen,
    handleMfaSuccess,
    handleMfaCancel,
  };
}
