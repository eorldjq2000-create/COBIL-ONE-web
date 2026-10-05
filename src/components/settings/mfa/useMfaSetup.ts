"use client";

import { useState, useEffect } from "react";
import { auth } from "@/lib/firebase";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

export function useMfaSetup(isOpen: boolean, isReauthRequired: boolean, onClose?: () => void) {
  const { t } = useLanguage();
  const [step, setStep] = useState<"reauth" | "init" | "qr" | "backup-codes" | "success">("init");
  const [password, setPassword] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [otpauthUrl, setOtpauthUrl] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPassword(""); setVerificationCode(""); setSecretKey(""); setOtpauthUrl("");
      setBackupCodes([]); setCopied(false); setCodesCopied(false);
      if (isReauthRequired) {
        setStep("reauth");
      } else {
        setStep("init");
        generateSecret();
      }
    }
  }, [isOpen, isReauthRequired]);

  const generateSecret = async () => {
    const user = auth.currentUser;
    if (!user) {
      toast.error(t("로그인이 필요합니다."));
      return;
    }
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || t("2차인증 설정 준비 중 오류가 발생했습니다."));
      }
      setSecretKey(data.secret);
      setOtpauthUrl(data.otpauthUrl);
      setStep("qr");
    } catch (err: any) {
      toast.error(err.message || t("2차인증 설정 준비 중 오류가 발생했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleReauthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !user.email) return toast.error(t("로그인 사용자 정보를 찾을 수 없습니다."));
    if (!password) return toast.error(t("비밀번호를 입력해주세요."));

    setLoading(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, password);
      await reauthenticateWithCredential(user, credential);
      setPassword("");
      setStep("init");
      await generateSecret();
    } catch (err: any) {
      toast.error(t("비밀번호가 일치하지 않거나 인증에 실패했습니다."));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = auth.currentUser;
    if (!user || !secretKey) return;
    if (verificationCode.trim().length !== 6) return toast.error(t("6자리 인증 코드를 올바르게 입력해주세요."));

    let currentCodeToSend: string | undefined = undefined;
    if (isReauthRequired) {
      const input = window.prompt(t("보안키 재설정을 위해 현재 OTP 6자리 또는 백업 코드를 입력해주세요."));
      if (!input || !input.trim()) {
        toast.error(t("현재 인증 코드가 필요합니다."));
        return;
      }
      currentCodeToSend = input.trim();
    }

    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/auth/mfa/verify-and-enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          secret: secretKey,
          code: verificationCode.trim(),
          ...(currentCodeToSend ? { current_code: currentCodeToSend } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || data.error || t("2차인증 등록 실패"));

      // 1. 등록 성공 즉시 백업코드를 먼저 표시
      if (data.backupCodes && Array.isArray(data.backupCodes)) {
        setBackupCodes(data.backupCodes);
        setStep("backup-codes");
      } else {
        setStep("success");
      }
      toast.success(t("2차인증이 성공적으로 등록되었습니다."));

      // 2. 그 다음 토큰 갱신 및 세션 재발급 시도 (실패해도 백업코드 화면 유지)
      try {
        const freshToken = await user.getIdToken(true);
        const sessionRes = await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: freshToken, token: freshToken }),
        });
        if (!sessionRes.ok) {
          const sessionErr = await sessionRes.json().catch(() => ({}));
          toast.error(sessionErr.error || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
        } else {
          if (typeof window !== "undefined") {
            localStorage.setItem(`mfa_verified_${user.uid}`, String(Date.now()));
          }
          if (!data.backupCodes || !Array.isArray(data.backupCodes) || data.backupCodes.length === 0) {
            setTimeout(() => { if (onClose) onClose(); }, 1500);
          }
        }
      } catch (sessionErr: any) {
        toast.error(sessionErr.message || t("세션 생성에 실패했습니다. 다시 로그인해주세요."));
      }
    } catch (err: any) {
      toast.error(err.message || t("2차인증 등록 실패"));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyBackupCodes = () => {
    if (backupCodes.length > 0) {
      navigator.clipboard.writeText(backupCodes.join("\n"));
      setCodesCopied(true);
      setTimeout(() => setCodesCopied(false), 2000);
      toast.success(t("백업 코드가 복사되었습니다."));
    }
  };

  const handleDownloadBackupCodes = () => {
    if (backupCodes.length > 0) {
      const text = `[COBIL-ONE MFA Backup Codes]\nGenerated: ${new Date().toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}\n\n${backupCodes.join("\n")}`;
      const blob = new Blob([text], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cobil_mfa_backup_codes.txt";
      a.click();
      URL.revokeObjectURL(url);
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
    step, setStep, password, setPassword, secretKey, otpauthUrl,
    verificationCode, setVerificationCode, backupCodes, loading, copied, codesCopied,
    handleReauthenticate, handleVerifyAndEnroll, handleCopyBackupCodes,
    handleDownloadBackupCodes, handleCopySecret,
  };
}
