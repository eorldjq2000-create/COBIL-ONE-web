"use client";

import React, { useState, useEffect } from "react";
import { auth } from "@/lib/firebase";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { sendSignInLinkToEmail } from "firebase/auth";

export function useMfaChallenge(isOpen: boolean, onSuccess: () => void) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"totp" | "backup-code">("totp");
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode("totp");
    setCode("");
    setBackupCode("");
    const user = auth.currentUser;
    if (!user) return;
    const key = `mfa_verified_${user.uid}`;
    const handler = (e: StorageEvent) => {
      if (e.key === key && e.newValue) {
        onSuccess();
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, [isOpen, onSuccess]);

  const handleRequestRecovery = async () => {
    const user = auth.currentUser;
    if (!user?.email) {
      toast.error(t("사용자 이메일 정보를 찾을 수 없습니다."));
      return;
    }
    setLoading(true);
    try {
      const actionCodeSettings = {
        url: `${window.location.origin}/${window.location.pathname.split("/")[1] || "ko"}/mfa-recovery`,
        handleCodeInApp: true,
      };
      await sendSignInLinkToEmail(auth, user.email, actionCodeSettings);
      window.localStorage.setItem("mfaRecoveryEmail", user.email);
      toast.success(t("복구 링크를 이메일로 보냈습니다. 메일함을 확인해주세요."));
    } catch (err: any) {
      console.error("MFA recovery email error:", err);
      toast.error(err.message || t("메일 발송에 실패했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) {
      toast.error(t("6자리 인증 코드를 올바르게 입력해주세요."));
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      toast.error(t("로그인 정보가 유효하지 않습니다. 다시 시도해주세요."));
      return;
    }

    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/verify-login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          code: code.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || t("2차인증 실패"));
      }

      if (!auth.currentUser) {
        toast.error(t("로그인 정보가 유효하지 않습니다. 다시 시도해주세요."));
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
        throw new Error(sessionErr.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
      }

      localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
      toast.success(t("2차인증이 완료되었습니다."));
      onSuccess();
    } catch (err: any) {
      console.error("MFA Sign-in verification error:", err);
      toast.error(err.message || t("2차인증 실패"));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyBackupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupCode.trim()) {
      toast.error(t("10자리 백업 코드를 입력해주세요."));
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      toast.error(t("로그인 정보가 유효하지 않습니다. 다시 시도해주세요."));
      return;
    }

    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/verify-backup-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          code: backupCode.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || t("백업 코드 인증 실패"));
      }

      if (!auth.currentUser) {
        toast.error(t("로그인 정보가 유효하지 않습니다. 다시 시도해주세요."));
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
        throw new Error(sessionErr.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
      }

      localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
      toast.success(t("백업 코드로 로그인되었습니다."));
      if (typeof data.remainingCodesCount === "number" && data.remainingCodesCount <= 2) {
        toast.warning(t("남은 백업 코드가 {n}개입니다. 보안 설정에서 새로운 백업 코드를 발급받으세요.").replace("{n}", String(data.remainingCodesCount)));
      }
      onSuccess();
    } catch (err: any) {
      console.error("MFA backup code verification error:", err);
      toast.error(err.message || t("백업 코드 인증 실패"));
    } finally {
      setLoading(false);
    }
  };

  return {
    mode, setMode, code, setCode, backupCode, setBackupCode, loading,
    handleRequestRecovery, handleVerify, handleVerifyBackupCode,
  };
}
