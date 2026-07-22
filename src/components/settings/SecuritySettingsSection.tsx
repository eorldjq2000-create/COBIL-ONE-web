"use client"

import React from 'react'
import { Lock, Mail } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface SecuritySettingsSectionProps {
  currentPassword: string
  setCurrentPassword: (v: string) => void
  newPassword: string
  setNewPassword: (v: string) => void
  confirmPassword: string
  setConfirmPassword: (v: string) => void
  isChangingPassword: boolean
  handleChangePassword: (e: React.FormEvent) => void
  
  // 이메일 관련 프롭스 추가
  newEmail: string
  setNewEmail: (v: string) => void
  isChangingEmail: boolean
  handleChangeEmail: (e: React.FormEvent) => void
}

export default function SecuritySettingsSection({
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  isChangingPassword,
  handleChangePassword,
  newEmail,
  setNewEmail,
  isChangingEmail,
  handleChangeEmail
}: SecuritySettingsSectionProps) {
    const { t } = useLanguage();
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-6">
      <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
        <Lock className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        {t('보안 및 개인 정보 설정')}</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 이메일 주소 변경 섹션 */}
        <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
          <form onSubmit={handleChangeEmail} className="space-y-4">
            <h3 className="text-sm font-bold flex items-center gap-1.5 text-neutral-850 dark:text-neutral-100">
              <Mail className="w-4 h-4 text-blue-500" />
              {t('이메일 주소 변경')}</h3>
            
            <div>
              <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('현재 로그인 비밀번호 (인증용)')}</label>
              <input 
                type="password" 
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                placeholder={t('현재 비밀번호를 입력해 주세요.')}
                className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('변경할 새로운 이메일')}</label>
              <input 
                type="email" 
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
                placeholder="new-email@company.com"
                className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button 
                type="submit"
                disabled={isChangingEmail}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-xs"
              >
                {isChangingEmail ? "변경 중..." : "이메일 주소 변경"}
              </button>
            </div>
          </form>
        </div>

        {/* 비밀번호 변경 섹션 */}
        <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
          <form onSubmit={handleChangePassword} className="space-y-4">
            <h3 className="text-sm font-bold flex items-center gap-1.5 text-neutral-850 dark:text-neutral-100">
              <Lock className="w-4 h-4 text-blue-500" />
              {t('비밀번호 변경')}</h3>

            <div>
              <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('현재 로그인 비밀번호 (인증용)')}</label>
              <input 
                type="password" 
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                placeholder={t('현재 비밀번호를 입력해 주세요.')}
                className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('변경할 새 비밀번호')}</label>
              <input 
                type="password" 
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                placeholder={t('새로운 비밀번호를 입력해 주세요.')}
                className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[10px] text-neutral-400 mt-1">{t('* 특수문자(!@#$ 등) 최소 1개 포함 필수')}</p>
            </div>

            <div>
              <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 block mb-1">{t('새 비밀번호 재확인')}</label>
              <input 
                type="password" 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder={t('새 비밀번호를 한번 더 입력해 주세요.')}
                className="w-full px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button 
                type="submit"
                disabled={isChangingPassword}
                className="px-4 py-2 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-xs"
              >
                {isChangingPassword ? "변경 중..." : "비밀번호 변경"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
