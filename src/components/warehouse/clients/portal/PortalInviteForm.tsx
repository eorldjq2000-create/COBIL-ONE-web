"use client";

import { useState } from 'react';
import { validateInviteInput } from './portalModal.logic';

interface PortalInviteFormProps {
  defaultEmail: string;
  defaultName: string;
  busy: boolean;
  t: (key: string) => string;
  onSubmit: (email: string, name: string) => Promise<boolean>;
  onCancel: () => void;
}

export function PortalInviteForm({
  defaultEmail,
  defaultName,
  busy,
  t,
  onSubmit,
  onCancel,
}: PortalInviteFormProps) {
  const [email, setEmail] = useState(defaultEmail);
  const [name, setName] = useState(defaultName);
  const [errField, setErrField] = useState<'email' | 'name' | null>(null);
  const [errCode, setErrCode] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateInviteInput({ email, name });
    if (!v.ok) {
      setErrField(v.field);
      setErrCode(v.code);
      return;
    }
    setErrField(null);
    setErrCode(null);
    setSubmitting(true);
    try {
      await onSubmit(v.email, v.name);
    } finally {
      setSubmitting(false);
    }
  };

  const emailErrorText = () => {
    if (errField !== 'email') return null;
    if (errCode === 'EMAIL_REQUIRED') return t('이메일을 입력하세요');
    if (errCode === 'EMAIL_FORMAT') return t('이메일 형식이 올바르지 않습니다');
    return null;
  };

  const nameErrorText = () => {
    if (errField !== 'name') return null;
    if (errCode === 'NAME_REQUIRED') return t('이름을 입력하세요');
    if (errCode === 'NAME_TOO_LONG') return t('이름은 40자까지입니다');
    return null;
  };

  const isPending = busy || submitting;

  return (
    <form onSubmit={handleSubmit} className="p-4 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-200 dark:border-neutral-700 space-y-4">
      <div className="space-y-1">
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t('이메일')}</label>
        <input
          type="email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); if (errField === 'email') setErrField(null); }}
          className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="user@example.com"
          disabled={isPending}
        />
        {errField === 'email' && <p className="text-xs text-red-500">{emailErrorText()}</p>}
      </div>

      <div className="space-y-1">
        <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400">{t('이름')}</label>
        <input
          type="text"
          value={name}
          onChange={(e) => { setName(e.target.value); if (errField === 'name') setErrField(null); }}
          className="w-full px-3 py-2 text-sm bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder={t('이름')}
          disabled={isPending}
        />
        {errField === 'name' && <p className="text-xs text-red-500">{nameErrorText()}</p>}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={isPending}
          className="px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg transition-colors min-h-[44px]"
        >
          {t('취소')}
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors min-h-[44px]"
        >
          {isPending ? t('만드는 중…') : t('담당자 초대')}
        </button>
      </div>
    </form>
  );
}
