"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { useLoginFlow } from "../hooks/useLoginFlow";
import { LoginHeader } from "./LoginHeader";
import { LoginForm } from "./LoginForm";
import { LoginSignupActions } from "./LoginSignupActions";

export function LoginCard() {
  const { t, lang } = useLanguage();
  const langPrefix = lang ? `/${lang.toLowerCase()}` : '';
  const {
    email,
    setEmail,
    password,
    setPassword,
    loading,
    handleLogin,
    handleKakao,
    error,
  } = useLoginFlow();

  return (
    <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
      <LoginHeader />
      {error && <p role="alert" aria-live="polite" className="my-4 text-red-600">{error}</p>}

      <LoginForm
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        loading={loading}
        onSubmit={handleLogin}
      />

      <div className="mt-4 text-center">
        <Link
          href={`${langPrefix}/forgot-password`}
          className="text-sm text-neutral-500 hover:text-blue-600 dark:hover:text-blue-400 font-medium transition-colors"
        >
          {t('비밀번호를 잊으셨나요?')}
        </Link>
      </div>

      <LoginSignupActions />
      {!isLocalInstallMode() && (
        <button type="button" disabled={loading} onClick={() => { void handleKakao(); }}
          className="w-full mt-4 rounded-xl p-3 bg-yellow-300 text-neutral-900 hover:bg-yellow-400 focus-visible:ring-2 disabled:opacity-50">
          {t('auth.kakao')}
        </button>
      )}
    </div>
  );
}
