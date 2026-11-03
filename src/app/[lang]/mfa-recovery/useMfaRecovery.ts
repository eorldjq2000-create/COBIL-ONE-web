"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { isSignInWithEmailLink, signInWithEmailLink } from "firebase/auth";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

export type MfaRecoveryStatus = "verifying" | "need-email" | "ready" | "backup-codes" | "success";

export function useMfaRecovery() {
  const router = useLocalizedRouter();
  const { t } = useLanguage();

  const [status, setStatus] = useState<MfaRecoveryStatus>("verifying");
  const [emailInput, setEmailInput] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);

  useEffect(() => {
    const run = async () => {
      if (!isSignInWithEmailLink(auth, window.location.href)) {
        toast.error(t("유효하지 않은 복구 링크입니다."));
        router.push("/login");
        return;
      }
      const email = window.localStorage.getItem("mfaRecoveryEmail");
      if (!email) {
        setStatus("need-email");
        return;
      }
      await completeSignIn(email);
    };
    run();
  }, []);

  const completeSignIn = async (emailToUse: string) => {
    setLoading(true);
    try {
      await signInWithEmailLink(auth, emailToUse, window.location.href);
      window.localStorage.removeItem("mfaRecoveryEmail");
      await generateSecret();
    } catch (err: any) {
      console.error("Email link sign in error:", err);
      toast.error(t("이메일 인증에 실패했습니다: ") + (err.message || ""));
      setStatus("need-email");
    } finally {
      setLoading(false);
    }
  };

  const handleManualEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) {
      toast.error(t("이메일을 입력해주세요."));
      return;
    }
    completeSignIn(emailInput.trim());
  };

  const generateSecret = async () => {
    const user = auth.currentUser;
    if (!user) {
      toast.error(t("사용자 인증 정보를 찾을 수 없습니다."));
      router.push("/ko/login");
      return;
    }
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(t("보안키 발급에 실패했습니다."));
        return;
      }
      setSecretKey(data.secret);
      setOtpauthUrl(data.otpauthUrl);
      setStatus("ready");
    } catch (err: any) {
      console.error("MFA secret setup error:", err);
      toast.error(t("보안키 발급 중 오류가 발생했습니다."));
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || code.trim().length !== 6) {
      toast.error(t("6자리 인증 코드를 올바르게 입력해주세요."));
      return;
    }
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/verify-and-enroll", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ secret: secretKey, code: code.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || t("인증에 실패했습니다."));
        return;
      }

      // 1. 등록 성공 즉시 백업코드를 먼저 표시
      if (data.backupCodes && Array.isArray(data.backupCodes)) {
        setBackupCodes(data.backupCodes);
        setStatus("backup-codes");
      } else {
        setStatus("success");
      }

      // 2. 그 다음 토큰 갱신 및 세션 재발급 시도 (실패해도 백업코드 화면 유지)
      try {
        if (!auth.currentUser) {
          toast.error(t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
          return;
        }

        const freshToken = await auth.currentUser.getIdToken(true);
        const sessionRes = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: freshToken, token: freshToken }),
        });
        if (!sessionRes.ok) {
          const sessionErr = await sessionRes.json().catch(() => ({}));
          toast.error(sessionErr.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
        } else {
          localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
          if (!data.backupCodes || !Array.isArray(data.backupCodes) || data.backupCodes.length === 0) {
            toast.success(t("2차인증이 재등록되었습니다. 다시 로그인해주세요."));
            setTimeout(() => router.push("/login"), 2000);
          }
        }
      } catch (sessionErr: any) {
        toast.error(sessionErr.message || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
      }
    } catch (err: any) {
      console.error("MFA verify and enroll error:", err);
      toast.error(err.message || t("2차인증 재등록 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleCopySecret = () => {
    if (secretKey) {
      navigator.clipboard.writeText(secretKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t("보안키가 복사되었습니다."));
    }
  };

  return {
    router, status, setStatus, emailInput, setEmailInput, secretKey, otpauthUrl,
    code, setCode, backupCodes, loading, copied, codesCopied, setCodesCopied,
    handleManualEmailSubmit, handleVerify, handleCopySecret,
  };
}
