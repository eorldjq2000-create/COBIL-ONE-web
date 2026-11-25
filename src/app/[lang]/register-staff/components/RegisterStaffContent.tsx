"use client";

import Link from "next/link";
import PolicyModal from "@/components/PolicyModal";
import { useLanguage } from "@/contexts/LanguageContext";
import StaffHeader from "./StaffHeader";
import StaffEmailInput from "./StaffEmailInput";
import StaffTermsSection from "./StaffTermsSection";
import { useRegisterStaffForm } from "../hooks/useRegisterStaffForm";

const inputCls = [
  "w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800",
  "rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow",
].join(" ");
const codeInputCls = `${inputCls} font-mono text-center tracking-widest uppercase`;

export default function RegisterStaffContent() {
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
    inviteCode,
    setInviteCode,
    loading,
    error,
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
    localMode,
    routeLang,
  } = useRegisterStaffForm();

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-neutral-50 dark:bg-black">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 rounded-3xl p-8 shadow-xl border border-neutral-200 dark:border-neutral-800">
        <StaffHeader />

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label htmlFor="staff-company-code" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('auth.optionalCompanyCode')}
            </label>
            <input
              id="staff-company-code"
              name="company_code"
              autoComplete="off"
              spellCheck={false}
              type="text"
              maxLength={100}
              value={company_code}
              onChange={(e) => setCompanyCode(e.target.value)}
              className={codeInputCls}
              placeholder={t('X7A9B2D4 또는 BR-XXXXXX')}
            />
          </div>

          <div>
            <label
              htmlFor="staff-invite-code"
              className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1 flex items-center justify-between"
            >
              <span>{t('auth.inviteToken')}</span>
              {inviteCode && (
                <span className="text-xs text-blue-600 dark:text-blue-400 font-normal">
                  {t('초대 코드가 적용되었습니다')}
                </span>
              )}
            </label>
            <input
              id="staff-invite-code"
              name="invite_token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={43}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              className={codeInputCls}
              placeholder={t('auth.inviteTokenHelp')}
            />
            {inviteCode && (
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                {t('auth.inviteTokenHelp')}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800">
            <label htmlFor="staff-user-name" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
              {t('이름 (사내 표출용)')}
            </label>
            <input
              id="staff-user-name"
              name="name"
              autoComplete="name"
              maxLength={100}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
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
              {t('auth.passwordHelp')}
            </label>
            <input
              id="staff-password"
              name="password"
              autoComplete="new-password"
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputCls}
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

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/50 dark:border-red-800 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {loading ? t('auth.loading') : localMode ? t('초대 수락 및 직원 가입') : t('auth.createIdentity')}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-neutral-100 dark:border-neutral-800 text-center">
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
