"use client";

import Link from "next/link";
import PolicyModal from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";
import StaffHeader from "./components/StaffHeader";
import StaffEmailInput from "./components/StaffEmailInput";
import StaffTermsSection from "./components/StaffTermsSection";
import { useRegisterStaffForm } from "./hooks/useRegisterStaffForm";

export default function RegisterStaffPage() {
  const { t } = useLanguage();
  const {
    name,
    setName,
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
    company_code,
    setCompanyCode,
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
  } = useRegisterStaffForm();

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <StaffHeader />

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label htmlFor="staff-company-code" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('회사 또는 지점 식별 코드')}
            </label>
            <input
              id="staff-company-code"
              type="text"
              required
              maxLength={15}
              value={company_code}
              onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-center tracking-widest uppercase transition-shadow"
              placeholder={t('X7A9B2D4 또는 BR-XXXXXX')}
            />
          </div>

          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <label htmlFor="staff-user-name" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('이름 (사내 표출용)')}
            </label>
            <input
              id="staff-user-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder={t('직원 이름')}
            />
          </div>

          <StaffEmailInput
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
            <label htmlFor="staff-password" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('비밀번호 (6자리 이상)')}
            </label>
            <input
              id="staff-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="••••••••"
            />
          </div>

          <StaffTermsSection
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
            {loading ? "가입 검증 중..." : "인증 후 직원 가입"}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center">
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
