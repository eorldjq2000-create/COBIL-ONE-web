"use client";

import { useState } from "react";
import { signInWithEmailAndPassword, getMultiFactorResolver } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";

export function useLoginFlow() {
  const { lang } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [mfaResolver, setMfaResolver] = useState<any>(null);
  const [isMfaOpen, setIsMfaOpen] = useState(false);
  const router = useRouter();

  const handleMfaSuccess = async (userCredential: any) => {
    setIsMfaOpen(false);
    setMfaResolver(null);
    await processPostLogin(userCredential);
  };

  const processPostLogin = async (userCredential: any) => {
    setLoading(true);
    try {
      // 페이지 이동 전 서버사이드 쿠키 동기화 시도 (Race Condition 방지)
      try {
        const token = await userCredential.user.getIdToken();
        const res = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token, token })
        });
        if (!res.ok) {
          console.warn("서버 세션 생성 응답 경고:", res.status);
        }
      } catch (sessionErr) {
        console.warn("서버 세션 생성 실패 (클라이언트 인증으로 진행):", sessionErr);
      }
      
      try {
        const isMobileDevice = typeof window !== 'undefined' && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
        const idToken = await userCredential.user.getIdToken();

        const recoverRes = await fetch("/api/auth/recover-account", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            email,
            isMobile: isMobileDevice,
            lang
          })
        });

        const data = await recoverRes.json();

        if (data.code === "ADMIN_REDIRECT" || data.code === "USER_WITHDRAWN") {
          toast.error(data.message);
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }

        if (!data.success) {
          toast.error(data.message || "계정 확인 실패");
          sessionStorage.removeItem("isLoggingIn");
          await auth.signOut();
          return;
        }

        if (data.sessionId) {
          localStorage.setItem("sessionId", data.sessionId);
        }

        if (data.isRecovered) {
          toast.success("기존 계정 권한이 성공적으로 복구되었습니다!");
        }

        toast.success("계정 확인 중...");
        router.push(data.targetPath);
      } catch (dbError) {
        console.error("Account recovery operation failed during login:", dbError);
        const isMobileDevice = typeof window !== 'undefined' && (/Mobile|Android|iP(hone|od|ad)/i.test(navigator.userAgent) || window.innerWidth < 768);
        const targetPath = isMobileDevice 
          ? `/${getRouteLocale(lang)}/mobile/dashboard` 
          : `/${getRouteLocale(lang)}/dashboard`;
        toast.success("로그인 성공 (일부 정보 불러오기 실패)");
        router.push(targetPath);
      }
    } finally {
      sessionStorage.removeItem("isLoggingIn");
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    sessionStorage.setItem("isLoggingIn", "true");
    sessionStorage.setItem("loginTimestamp", Date.now().toString());
    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      await processPostLogin(userCredential);
    } catch (error: any) {
      console.error("Login auth error:", error);
      if (error.code === "auth/multi-factor-auth-required") {
        const resolver = getMultiFactorResolver(auth, error);
        setMfaResolver(resolver);
        setIsMfaOpen(true);
        setLoading(false);
        return;
      }

      if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
        toast.error("로그인 실패: 이메일이나 비밀번호를 확인해주세요.");
      } else if (error.code === 'auth/too-many-requests') {
        toast.error("너무 많은 로그인 시도가 있었습니다. 잠시 후 다시 시도해주세요.");
      } else {
        toast.error("로그인 처리 중 오류가 발생했습니다: " + (error.message || "알 수 없는 오류"));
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
    mfaResolver,
    isMfaOpen,
    setIsMfaOpen,
    handleMfaSuccess
  };
}
