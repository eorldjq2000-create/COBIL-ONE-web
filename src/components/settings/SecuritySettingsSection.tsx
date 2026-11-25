"use client";

import React from 'react';
import { Lock } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { isLocalInstallMode } from "@/lib/local/localMode";
import EmailChangeForm from "./security/EmailChangeForm";
import PasswordChangeForm from "./security/PasswordChangeForm";
import PinSettingsForm from "./security/PinSettingsForm";

interface SecuritySettingsSectionProps {
  currentPassword: string;
  setCurrentPassword: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  confirmPassword: string;
  setConfirmPassword: (v: string) => void;
  isChangingPassword: boolean;
  handleChangePassword: (e: React.FormEvent) => void;
  
  newEmail: string;
  setNewEmail: (v: string) => void;
  isChangingEmail: boolean;
  handleChangeEmail: (e: React.FormEvent) => void;

  pinCurrent?: string;
  setPinCurrent?: (v: string) => void;
  pinNew?: string;
  setPinNew?: (v: string) => void;
  pinConfirm?: string;
  setPinConfirm?: (v: string) => void;
  isChangingPin?: boolean;
  handleChangePin?: (e: React.FormEvent) => void;
  hasPinSet?: boolean;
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
  handleChangeEmail,
  pinCurrent = "",
  setPinCurrent,
  pinNew = "",
  setPinNew,
  pinConfirm = "",
  setPinConfirm,
  isChangingPin = false,
  handleChangePin,
  hasPinSet = false
}: SecuritySettingsSectionProps) {
  const { t } = useLanguage();
  const localMode = isLocalInstallMode();

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-6">
      <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
        <Lock className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        {t('보안 및 개인 정보 설정')}
      </h2>

      {localMode ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <PasswordChangeForm
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            confirmPassword={confirmPassword}
            setConfirmPassword={setConfirmPassword}
            isChangingPassword={isChangingPassword}
            handleChangePassword={handleChangePassword}
          />
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4 text-sm text-neutral-600 dark:text-neutral-400 space-y-2">
            <p className="font-semibold text-neutral-900 dark:text-neutral-100">{t('로컬 설치형 보안 안내')}</p>
            <p>{t('이메일 주소 변경은 직원 관리 화면에서 새 초대 코드를 발급해 진행하세요.')}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <EmailChangeForm
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            newEmail={newEmail}
            setNewEmail={setNewEmail}
            isChangingEmail={isChangingEmail}
            handleChangeEmail={handleChangeEmail}
          />

          <PasswordChangeForm
            currentPassword={currentPassword}
            setCurrentPassword={setCurrentPassword}
            newPassword={newPassword}
            setNewPassword={setNewPassword}
            confirmPassword={confirmPassword}
            setConfirmPassword={setConfirmPassword}
            isChangingPassword={isChangingPassword}
            handleChangePassword={handleChangePassword}
          />

          <PinSettingsForm
            pinCurrent={pinCurrent}
            setPinCurrent={setPinCurrent}
            pinNew={pinNew}
            setPinNew={setPinNew}
            pinConfirm={pinConfirm}
            setPinConfirm={setPinConfirm}
            isChangingPin={isChangingPin}
            handleChangePin={handleChangePin}
            hasPinSet={hasPinSet}
          />
        </div>
      )}
    </section>
  );
}
