"use client";

import React from "react";
import { Mail, LifeBuoy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MfaNumericKeypad } from "../mfa/MfaNumericKeypad";

/** TOTP 6-digit code form inside MfaChallengeModal */
interface Props {
  code: string;
  setCode: React.Dispatch<React.SetStateAction<string>>;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onUseBackupCode: () => void;
  onRequestRecovery: () => void;
  onCancel: () => void;
}

export function MfaTotpForm({ code, setCode, loading, onSubmit, onUseBackupCode, onRequestRecovery, onCancel }: Props) {
  const { t } = useLanguage();
  return (
    <form onSubmit={onSubmit} className="space-y-5">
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
        <MfaNumericKeypad
          onAppend={(digit) => setCode((prev) => (prev.length < 6 ? prev + digit : prev))}
          onClear={() => setCode("")}
          onBackspace={() => setCode((prev) => prev.slice(0, -1))}
        />
      </div>

      <div className="flex flex-col items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onUseBackupCode}
          className="inline-flex items-center gap-1.5 text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
        >
          <LifeBuoy className="w-3.5 h-3.5" />
          {t("백업 코드 사용")}
        </button>
        <button
          type="button"
          onClick={onRequestRecovery}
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
  );
}
