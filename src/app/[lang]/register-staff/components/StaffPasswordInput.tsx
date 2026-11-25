"use client";

import { useLanguage } from "@/contexts/LanguageContext";

interface StaffPasswordInputProps {
  password: string;
  setPassword: (val: string) => void;
  inputCls: string;
}

export default function StaffPasswordInput({ password, setPassword, inputCls }: StaffPasswordInputProps) {
  const { t } = useLanguage();
  return (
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
  );
}
