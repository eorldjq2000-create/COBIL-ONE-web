"use client";

import Link from "next/link";
import PolicyModal from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";
import RegisterHeader from "./components/RegisterHeader";
import RegisterEmailInput from "./components/RegisterEmailInput";
import RegisterTermsSection from "./components/RegisterTermsSection";
import { useRegisterMasterForm } from "./hooks/useRegisterMasterForm";

export default function RegisterMasterPage() {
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

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <RegisterHeader />

        <form onSubmit={handleRegister} className="space-y-4">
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
            agreeMarketing={agreeMarketing}
            setAgreeMarketing={setAgreeMarketing}
            onOpenPolicyModal={handleOpenPolicyModal}
          />

          <button
            type="submit"
            disabled={loading}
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
