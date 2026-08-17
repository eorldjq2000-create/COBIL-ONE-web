"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { ChevronDown } from "lucide-react";

interface StaffEmailInputProps {
  emailId: string;
  setEmailId: (val: string) => void;
  emailDomain: string;
  setEmailDomain: (val: string) => void;
  customDomain: string;
  setCustomDomain: (val: string) => void;
  isDomainDropdownOpen: boolean;
  setIsDomainDropdownOpen: (open: boolean) => void;
}

const DOMAIN_OPTIONS = [
  { value: "@gmail.com", label: "@gmail.com" },
  { value: "@naver.com", label: "@naver.com" },
  { value: "@daum.net", label: "@daum.net" },
  { value: "@kakao.com", label: "@kakao.com" },
  { value: "direct", label: "직접입력 (Custom)" }
];

export default function StaffEmailInput({
  emailId,
  setEmailId,
  emailDomain,
  setEmailDomain,
  customDomain,
  setCustomDomain,
  isDomainDropdownOpen,
  setIsDomainDropdownOpen,
}: StaffEmailInputProps) {
  const { t } = useLanguage();

  return (
    <div>
      <label htmlFor="staff-email-id" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">
        {t('로그인 이메일')}
      </label>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <input
            id="staff-email-id"
            type="text"
            required
            value={emailId}
            onChange={(e) => setEmailId(e.target.value)}
            className="flex-1 p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
            placeholder={t('아이디')}
          />
          <div className="relative flex-1">
            <button
              type="button"
              onClick={() => setIsDomainDropdownOpen(!isDomainDropdownOpen)}
              className="w-full flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow text-neutral-700 dark:text-neutral-300"
            >
              <span>{emailDomain === 'direct' ? t('직접입력') : emailDomain}</span>
              <ChevronDown className="w-4 h-4 text-neutral-400" />
            </button>
            
            {isDomainDropdownOpen && (
              <div translate="no" className="absolute z-10 w-full mt-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                {DOMAIN_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setEmailDomain(option.value);
                      if (option.value !== 'direct') setCustomDomain('');
                      setIsDomainDropdownOpen(false);
                    }}
                    className={`w-full text-left px-4 py-3 text-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors ${
                      emailDomain === option.value 
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/20 dark:text-blue-400 font-semibold' 
                        : 'text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {emailDomain === 'direct' && (
          <div className="flex items-center gap-2">
            <span className="text-neutral-500 font-medium px-2">@</span>
            <input
              type="text"
              required
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              className="flex-1 p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              placeholder="company.com"
            />
          </div>
        )}
      </div>
    </div>
  );
}
