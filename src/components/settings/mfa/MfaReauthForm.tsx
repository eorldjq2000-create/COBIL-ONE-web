"use client";

import React from "react";
import { KeyRound } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MfaReauthFormProps {
  password: string;
  setPassword: (val: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onCancel?: () => void;
}

export function MfaReauthForm({
  password,
  setPassword,
  loading,
  onSubmit,
  onCancel,
}: MfaReauthFormProps) {
  const { t } = useLanguage();

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/50 rounded-xl flex items-start gap-2 text-xs text-indigo-800 dark:text-indigo-300">
        <KeyRound className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
        <span>
          {t("보안 강화를 위해 현재 계정의 비밀번호를 재입력해야 보안키 재설정을 진행할 수 있습니다.")}
        </span>
      </div>

      <div>
        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
          {t("현재 비밀번호")}
        </label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition text-sm text-neutral-900 dark:text-white"
          required
          autoFocus
        />
      </div>

      <div className="flex items-center gap-3 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-3 px-4 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold text-sm rounded-xl transition"
          >
            {t("취소")}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !password}
          className="flex-1 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition flex items-center justify-center gap-2"
        >
          {loading && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
          {t("비밀번호 확인 및 다음")}
        </button>
      </div>
    </form>
  );
}
