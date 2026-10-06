import React from 'react'
import { ShieldCheck } from 'lucide-react'
import { useRouter, useParams } from 'next/navigation'
import AlarmCenterSection from "@/components/settings/AlarmCenterSection"
import SecuritySettingsSection from "@/components/settings/SecuritySettingsSection"
import MfaToggleSection from "@/components/settings/MfaToggleSection"
import { useLanguage } from "@/contexts/LanguageContext"

interface SecurityTabContentProps {
  appUser: any
  enableAbnormalQty: boolean
  setEnableAbnormalQty: (val: boolean) => void
  abnormalQtyThreshold: number
  setAbnormalQtyThreshold: (val: number) => void
  isSavingAlarms: boolean
  handleSaveAlarmSettings: () => void
  currentPassword: string
  setCurrentPassword: (val: string) => void
  newPassword: string
  setNewPassword: (val: string) => void
  confirmPassword: string
  setConfirmPassword: (val: string) => void
  isChangingPassword: boolean
  handleChangePassword: (e: React.FormEvent) => void
  newEmail: string
  setNewEmail: (val: string) => void
  isChangingEmail: boolean
  handleChangeEmail: (e: React.FormEvent) => void
  pinCurrent: string
  setPinCurrent: (val: string) => void
  pinNew: string
  setPinNew: (val: string) => void
  pinConfirm: string
  setPinConfirm: (val: string) => void
  isChangingPin: boolean
  handleChangePin: (e: React.FormEvent) => void
}

export function SecurityTabContent({
  appUser,
  enableAbnormalQty,
  setEnableAbnormalQty,
  abnormalQtyThreshold,
  setAbnormalQtyThreshold,
  isSavingAlarms,
  handleSaveAlarmSettings,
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
  handleChangeEmail,
  pinCurrent,
  setPinCurrent,
  pinNew,
  setPinNew,
  pinConfirm,
  setPinConfirm,
  isChangingPin,
  handleChangePin
}: SecurityTabContentProps) {
  const { t } = useLanguage(), nextRouter = useRouter(), { lang = 'ko' } = useParams<{ lang?: string }>() || {};

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* WORM 감사 로그 진입 카드 */}
      <div className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm flex items-center justify-between">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white text-base flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-500" />
            {t('WORM 감사 로그 (무결성 보장)')}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t('SHA-256 체인 해시 기반 영구 삭제/위변조 방지 컴플라이언스 감사 이력을 조회합니다.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(appUser?.role === 'master' || appUser?.rank === '대표') && (
            <button onClick={() => nextRouter.push(`/${lang}/settings/audit-logs`)}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-900 text-white font-bold text-xs rounded-xl shadow transition whitespace-nowrap">
              {t('감사 로그 보기')}
            </button>
          )}
          <button onClick={() => nextRouter.push('/settings/compliance/worm')}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition whitespace-nowrap">
            {t('감사 로그 조회')}
          </button>
        </div>
      </div>

      {/* 접속기록 점검 진입 카드 */}
      <div className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm flex items-center justify-between mt-4">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white text-base flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-500" />
            {t('접속기록 점검')}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t('개인정보 취급자의 접속기록을 점검하고 보존합니다.')}
          </p>
        </div>
        <button onClick={() => nextRouter.push(`/${lang}/settings/access-logs`)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition whitespace-nowrap">
          {t('접속기록 보기')}
        </button>
      </div>

      <AlarmCenterSection
        appUser={appUser}
        enableAbnormalQty={enableAbnormalQty}
        setEnableAbnormalQty={setEnableAbnormalQty}
        abnormalQtyThreshold={abnormalQtyThreshold}
        setAbnormalQtyThreshold={setAbnormalQtyThreshold}
        isSavingAlarms={isSavingAlarms}
        handleSaveAlarmSettings={handleSaveAlarmSettings}
      />
      <MfaToggleSection appUser={appUser} />
      <SecuritySettingsSection
        currentPassword={currentPassword}
        setCurrentPassword={setCurrentPassword}
        newPassword={newPassword}
        setNewPassword={setNewPassword}
        confirmPassword={confirmPassword}
        setConfirmPassword={setConfirmPassword}
        isChangingPassword={isChangingPassword}
        handleChangePassword={handleChangePassword}
        newEmail={newEmail}
        setNewEmail={setNewEmail}
        isChangingEmail={isChangingEmail}
        handleChangeEmail={handleChangeEmail}
        pinCurrent={pinCurrent}
        setPinCurrent={setPinCurrent}
        pinNew={pinNew}
        setPinNew={setPinNew}
        pinConfirm={pinConfirm}
        setPinConfirm={setPinConfirm}
        isChangingPin={isChangingPin}
        handleChangePin={handleChangePin}
        hasPinSet={!!appUser?.hasPinSet}
      />
    </div>
  )
}
