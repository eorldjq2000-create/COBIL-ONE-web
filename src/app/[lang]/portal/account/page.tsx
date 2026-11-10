'use client';

import React, { useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { usePortal } from '@/components/portal/PortalContext';
import { patchPortalMe } from '@/lib/portal/client/portalApi';
import { PasswordChangeCard } from '@/components/portal/PasswordChangeCard';
import { User, LogOut, CheckCircle2, Loader2 } from 'lucide-react';

export default function PortalAccountPage() {
  const { t } = useLanguage();
  const { me, refreshMe, logout } = usePortal();

  const [name, setName] = useState(me?.name || '');
  const [nameSaving, setNameSaving] = useState(false);
  const [nameSuccess, setNameSuccess] = useState(false);
  const work = useRef<{ signature: string; key: string } | null>(null);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const signature = JSON.stringify({ name: trimmed });
    if (work.current?.signature !== signature) {
      work.current = { signature, key: crypto.randomUUID() };
    }
    const idempotencyKey = work.current.key;

    setNameSaving(true);
    setNameSuccess(false);
    try {
      await patchPortalMe({ name: trimmed }, idempotencyKey);
      await refreshMe();
      setNameSuccess(true);
      work.current = null;
    } catch {
      // Keep work.current on failure so retrying preserves Idempotency-Key
    } finally {
      setNameSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('계정 관리')}</h1>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('계정 정보 확인 및 비밀번호 변경을 진행하세요')}</p>
      </div>

      {/* Profile info card */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-neutral-100 dark:border-neutral-800 pb-3">
          <User className="w-4 h-4 text-blue-600" />
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('기본 정보')}</h2>
        </div>

        <form onSubmit={handleSaveName} className="space-y-4 text-xs">
          <div>
            <label className="text-neutral-500 block mb-1">{t('거래처명')}</label>
            <input
              type="text"
              value={me?.client_name || ''}
              disabled
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="text-neutral-500 block mb-1">{t('이메일 계정')}</label>
            <input
              type="email"
              value={me?.email || ''}
              disabled
              className="w-full px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="text-neutral-700 dark:text-neutral-300 font-semibold block mb-1">{t('담당자 이름')}</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('담당자 이름')}
                required
                className="flex-1 px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100"
              />
              <button
                type="submit"
                disabled={nameSaving || !name.trim()}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 transition-colors"
              >
                {nameSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span>{t('수정')}</span>}
              </button>
            </div>
          </div>
          {nameSuccess && (
            <p className="text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{t('이름이 성공적으로 저장되었습니다.')}</span>
            </p>
          )}
        </form>
      </div>

      {/* Password change card */}
      <PasswordChangeCard />

      {/* Logout Card */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">{t('로그아웃')}</h2>
          <p className="text-xs text-neutral-500 mt-0.5">{t('포털 세션을 종료하고 로그인 화면으로 이동합니다')}</p>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="px-4 py-2 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1.5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{t('로그아웃')}</span>
        </button>
      </div>
    </div>
  );
}
