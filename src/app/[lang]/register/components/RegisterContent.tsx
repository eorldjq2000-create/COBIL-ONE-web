"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import PolicyModal from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";
import RegisterHeader from "./RegisterHeader";
import RegisterEmailInput from "./RegisterEmailInput";
import RegisterTermsSection from "./RegisterTermsSection";
import { useRegisterMasterForm } from "../hooks/useRegisterMasterForm";

export default function RegisterContent() {
  const { t } = useLanguage();
  const {
    name,
    setName,
    companyName,
    setCompanyName,
    emailId,
    setEmailId,
    emailDomain,
    setEmailDomain,
    customDomain,
    setCustomDomain,
    isDomainDropdownOpen,
    setIsDomainDropdownOpen,
    password,
    setPassword,
    loading,
    agreeTerms,
    setAgreeTerms,
    agreePrivacy,
    setAgreePrivacy,
    agreeMarketing,
    setAgreeMarketing,
    isModalOpen,
    setIsModalOpen,
    modalType,
    handleRegister,
    handleOpenPolicyModal,
  } = useRegisterMasterForm();

  const [agreeDpa, setAgreeDpa] = useState(false);
  const agreeDpaRef = useRef(agreeDpa);
  useEffect(() => {
    agreeDpaRef.current = agreeDpa;
  }, [agreeDpa]);

  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (input, init) => {
      if (typeof input === "string" && input.includes("/api/auth/register-master") && init?.body) {
        try {
          const parsed = JSON.parse(init.body as string);
          parsed.agreeDpa = agreeDpaRef.current;
          init.body = JSON.stringify(parsed);
        } catch {}
      }
      return originalFetch(input, init);
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agreeDpa) {
      toast.error(t("필수 약관에 동의해 주세요."));
      return;
    }
    return handleRegister(e);
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <RegisterHeader />

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="reg-company-name" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('회사명 (또는 상호명)')}
            </label>
            <input
              id="reg-company-name"
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder={t('코빌 주식회사')}
            />
          </div>
          <div>
            <label htmlFor="reg-user-name" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('대표자 이름')}
            </label>
            <input
              id="reg-user-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder={t('홍길동')}
            />
          </div>

          <RegisterEmailInput
            emailId={emailId}
            setEmailId={setEmailId}
            emailDomain={emailDomain}
            setEmailDomain={setEmailDomain}
            customDomain={customDomain}
            setCustomDomain={setCustomDomain}
            isDomainDropdownOpen={isDomainDropdownOpen}
            setIsDomainDropdownOpen={setIsDomainDropdownOpen}
          />

          <div>
            <label htmlFor="reg-password" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('비밀번호 (6자리 이상)')}
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="••••••••"
            />
          </div>

          <RegisterTermsSection
            agreeTerms={agreeTerms}
            setAgreeTerms={setAgreeTerms}
            agreePrivacy={agreePrivacy}
            setAgreePrivacy={setAgreePrivacy}
            agreeDpa={agreeDpa}
            setAgreeDpa={setAgreeDpa}
            agreeMarketing={agreeMarketing}
            setAgreeMarketing={setAgreeMarketing}
            onOpenPolicyModal={handleOpenPolicyModal}
          />

          <button
            type="submit"
            disabled={loading || !agreeTerms || !agreePrivacy || !agreeDpa}
            className="w-full py-3 mt-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? "계정 생성 중..." : "회사 생성 및 가입"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center flex flex-col gap-2">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t('이미 계정이 있으신가요?')}{" "}
            <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium hover:underline">
              {t('로그인하기')}
            </Link>
          </p>
        </div>
      </div>
      
      <PolicyModal 
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        type={modalType}
      />
    </main>
  );
}
