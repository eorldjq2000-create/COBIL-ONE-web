"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useLoginFlow } from "../hooks/useLoginFlow";
import { LoginHeader } from "./LoginHeader";
import { LoginForm } from "./LoginForm";
import { LoginSignupActions } from "./LoginSignupActions";
import MfaChallengeModal from "@/components/settings/MfaChallengeModal";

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
    isMfaOpen,
    handleMfaSuccess,
    handleMfaCancel,
  } = useLoginFlow();

  return (
    <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
      <LoginHeader />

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

      <MfaChallengeModal
        isOpen={isMfaOpen}
        onSuccess={handleMfaSuccess}
        onCancel={handleMfaCancel}
      />
    </div>
  );
}
