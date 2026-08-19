"use client";

import React from "react";
import { KeyRound } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MfaBackupCodeFormProps {
  backupCode: string;
  setBackupCode: (code: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
  onSwitchToTotp: () => void;
}

export function MfaBackupCodeForm({
  backupCode,
  setBackupCode,
  loading,
  onSubmit,
  onCancel,
  onSwitchToTotp,
}: MfaBackupCodeFormProps) {
  const { t } = useLanguage();

  return (
    <form onSubmit={onSubmit} className="space-y-5">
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
          onClick={onSwitchToTotp}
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
          {loading && (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          )}
          {t("백업 코드로 로그인")}
        </button>
      </div>
    </form>
  );
}
