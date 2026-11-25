"use client";

import Link from "next/link";
import PolicyModal from "@/components/PolicyModal";
import LicenseCodeInput from "@/components/local/LicenseCodeInput";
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
    licenseCode,
    setLicenseCode,
    localMode,
    routeLang,
    loading,
    error,
    agreeTerms,
    setAgreeTerms,
    agreePrivacy,
    setAgreePrivacy,
    agreeDpa,
    setAgreeDpa,
    agreeMarketing,
    setAgreeMarketing,
    isModalOpen,
    setIsModalOpen,
    modalType,
    handleRegister,
    handleOpenPolicyModal,
  } = useRegisterMasterForm();

  return (
    <main className="min-h-screen flex items-center justify-center p-4 break-keep bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <RegisterHeader />

        <form onSubmit={handleRegister} aria-describedby={error ? 'register-error' : undefined} className="space-y-4">
          <div>
            <label htmlFor="reg-company-name" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('회사명 (또는 상호명)')}
            </label>
            <input
              id="reg-company-name"
              name="organization"
              autoComplete="organization"
              maxLength={200}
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
              name="name"
              autoComplete="name"
              maxLength={100}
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
              {t('auth.passwordHelp')}
            </label>
            <input
              id="reg-password"
              name="password"
              autoComplete="new-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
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

          {localMode && (
            <div>
              <label htmlFor="reg-license-code" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                {t('local.modal.codeLabel')}
              </label>
              <LicenseCodeInput
                id="reg-license-code"
                name="license_code"
                value={licenseCode}
                onChange={setLicenseCode}
                disabled={loading}
                required
              />
            </div>
          )}

          {error && (
            <p
              id="register-error"
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-4 bg-blue-600 hover:bg-blue-700 focus-visible:ring-2 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? t('auth.loading') : localMode ? t('회사 등록 및 시작하기') : t('auth.createIdentity')}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center flex flex-col gap-2">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t('이미 계정이 있으신가요?')}{" "}
            <Link href={`/${routeLang}/login`} className="text-blue-600 dark:text-blue-400 font-medium hover:underline focus-visible:ring-2">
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
