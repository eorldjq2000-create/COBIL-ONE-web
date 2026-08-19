"use client";

import React, { useState } from "react";
import { MultiFactorResolver, TotpMultiFactorGenerator } from "firebase/auth";
import { ShieldCheck, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";

interface MfaChallengeModalProps {
  isOpen: boolean;
  resolver: MultiFactorResolver | null;
  onSuccess: (userCredential: any) => void;
  onCancel: () => void;
}

export default function MfaChallengeModal({
  isOpen,
  resolver,
  onSuccess,
  onCancel,
}: MfaChallengeModalProps) {
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen || !resolver) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length !== 6) {
      toast.error(t("6자리 인증 코드를 올바르게 입력해주세요."));
      return;
    }

    setLoading(true);
    try {
      // TOTP hint 선택
      const totpHint = resolver.hints.find(
        (hint) => hint.factorId === TotpMultiFactorGenerator.FACTOR_ID
      );

      if (!totpHint) {
        toast.error(t("TOTP multi-factor hint를 찾을 수 없습니다."));
        setLoading(false);
        return;
      }

      const assertion = TotpMultiFactorGenerator.assertionForSignIn(
        totpHint.uid,
        code.trim()
      );

      const userCredential = await resolver.resolveSignIn(assertion);
      toast.success(t("2차 인증이 완료되었습니다."));
      onSuccess(userCredential);
    } catch (err: any) {
      console.error("MFA Sign-in verification error:", err);
      if (err.code === "auth/invalid-verification-code") {
        toast.error(t("인증 코드가 올바르지 않습니다. 다시 확인해주세요."));
      } else {
        toast.error(err.message || t("MFA 인증 실패"));
      }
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
              {t("2차 인증 (TOTP)")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t("인증 앱에 표시된 6자리 보안 코드를 입력하세요.")}
            </p>
          </div>
        </div>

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
      </div>
    </div>
  );
}
