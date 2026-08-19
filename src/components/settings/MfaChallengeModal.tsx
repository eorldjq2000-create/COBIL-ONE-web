"use client";

import React, { useState, useEffect } from "react";
import { auth } from "@/lib/firebase";
import { KeyRound, Mail, LifeBuoy } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { sendSignInLinkToEmail } from "firebase/auth";

interface MfaChallengeModalProps {
  isOpen: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function MfaChallengeModal({
  isOpen,
  onSuccess,
  onCancel,
}: MfaChallengeModalProps) {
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

  if (!isOpen) return null;

  const handleRequestRecovery = async () => {
    const user = auth.currentUser;
    if (!user?.email) {
      toast.error(t("사용자 이메일 정보를 찾을 수 없습니다."));
      return;
    }
    setLoading(true);
    try {
      const actionCodeSettings = {
        url: `${window.location.origin}/ko/mfa-recovery`,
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

      toast.success(t("2차인증이 완료되었습니다."));
      if (auth.currentUser) {
        localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
      }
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

      toast.success(t("백업 코드로 로그인되었습니다."));
      if (typeof data.remainingCodesCount === "number" && data.remainingCodesCount <= 2) {
        toast.warning(t(`남은 백업 코드가 ${data.remainingCodesCount}개입니다. 보안 설정에서 새로운 백업 코드를 발급받으세요.`));
      }

      if (auth.currentUser) {
        localStorage.setItem(`mfa_verified_${auth.currentUser.uid}`, String(Date.now()));
      }
      onSuccess();
    } catch (err: any) {
      console.error("MFA backup code verification error:", err);
      toast.error(err.message || t("백업 코드 인증 실패"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-6 md:p-8 shadow-2xl border border-neutral-200 dark:border-neutral-800 space-y-6">
        <div className="flex items-center gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/50 rounded-2xl text-indigo-600 dark:text-indigo-400">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              {mode === "totp" ? t("2차인증 (TOTP)") : t("백업 코드로 로그인")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {mode === "totp"
                ? t("인증 앱에 표시된 6자리 보안 코드를 입력하세요.")
                : t("발급받은 10자리 1회용 백업 코드를 입력하세요.")}
            </p>
          </div>
        </div>

        {mode === "totp" ? (
          <form onSubmit={handleVerify} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
                {t("OTP 인증 코드")}
              </label>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full text-center tracking-[0.5em] text-xl font-mono px-4 py-3.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition"
                autoFocus
                required
              />
              <div className="grid grid-cols-3 gap-2 mt-3">
                {['1','2','3','4','5','6','7','8','9'].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCode((prev) => (prev.length < 6 ? prev + n : prev))}
                    className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCode('')}
                  className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
                >
                  {t("지우기")}
                </button>
                <button
                  type="button"
                  onClick={() => setCode((prev) => (prev.length < 6 ? prev + '0' : prev))}
                  className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setCode((prev) => prev.slice(0, -1))}
                  className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
                >
                  ←
                </button>
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMode("backup-code")}
                className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                {t("백업 코드 사용")}
              </button>
              <button
                type="button"
                onClick={handleRequestRecovery}
                disabled={loading}
                className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-medium"
              >
                <Mail className="w-3.5 h-3.5" />
                {t("인증 앱을 분실하셨나요? 이메일로 2차인증 재등록")}
              </button>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={loading}
                className="flex-1 py-3 px-4 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold text-sm rounded-xl transition"
              >
                {t("취소")}
              </button>
              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
              >
                {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {t("인증 및 로그인")}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyBackupCode} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
                {t("10자리 백업 코드")}
              </label>
              <input
                type="text"
                maxLength={12}
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                placeholder="ABC234GHJK"
                className="w-full text-center tracking-[0.2em] text-lg font-mono px-4 py-3.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition uppercase"
                autoFocus
                required
              />
            </div>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setMode("totp")}
                className="inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors font-medium"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t("TOTP 6자리 코드로 돌아가기")}
              </button>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                disabled={loading}
                className="flex-1 py-3 px-4 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold text-sm rounded-xl transition"
              >
                {t("취소")}
              </button>
              <button
                type="submit"
                disabled={loading || !backupCode.trim()}
                className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
              >
                {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {t("백업 코드로 로그인")}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

