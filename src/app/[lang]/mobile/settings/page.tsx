"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { ChevronLeft, User, Globe, Moon, Sun, LogOut, ShieldCheck, Building, Key } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { auth } from '@/lib/firebase';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';

export default function SettingsPage() {
  const { t, lang, setLang } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();
  const { theme, setTheme } = useTheme();

  const handleLogout = async () => {
    try {
      await auth.signOut();
      toast.success(t('로그아웃 되었습니다.'));
      router.push(`/${lang}/login`);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 font-jakarta pb-28">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/90 dark:bg-[#090A0F]/90 backdrop-blur-xl px-5 py-4 flex items-center border-b border-neutral-200/50 dark:border-neutral-800">
        <button 
          onClick={() => router.back()}
          className="p-2 -ml-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        >
          <ChevronLeft className="w-6 h-6 text-neutral-800 dark:text-neutral-200" />
        </button>
        <h1 className="text-lg font-black text-neutral-900 dark:text-white ml-2">{t('모바일 설정')}</h1>
      </header>

      <main className="p-5 space-y-6">
        {/* User Profile Card */}
        <section className="p-5 bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/60 dark:border-neutral-800 shadow-sm flex items-center gap-4">
          <div className="w-14 h-14 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-2xl flex items-center justify-center text-white font-black text-xl shadow-md">
            {appUser?.user_name?.slice(0, 1) || 'U'}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-base text-neutral-900 dark:text-white">{appUser?.user_name || '사용자'}</h2>
              <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-bold text-[10px] rounded-md">
                {appUser?.rank || '대표'}
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">{appUser?.email}</p>
            <div className="flex items-center gap-1.5 mt-2 text-[11px] text-neutral-500 font-medium">
              <Building className="w-3.5 h-3.5 text-neutral-400" />
              <span>{appUser?.company_name || 'COBIL-ONE'}</span>
            </div>
          </div>
        </section>

        {/* General Settings */}
        <section className="space-y-3">
          <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider px-1">{t('일반 설정')}</h3>
          
          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/60 dark:border-neutral-800 overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800">
            
            {/* Language Selector */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
                  <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t('다국어 설정')}</div>
                  <div className="text-xs text-neutral-400">{t('원하시는 표시 언어를 선택하세요')}</div>
                </div>
              </div>
              <select
                value={lang}
                onChange={(e) => {
                  const newLang = e.target.value as any;
                  setLang(newLang);
                  const currentPath = window.location.pathname;
                  const newPath = currentPath.replace(/^\/(ko|en|ja|jp|zh)/i, `/${newLang.toLowerCase()}`);
                  if (newPath !== currentPath) {
                    router.push(newPath);
                  }
                }}
                className="bg-neutral-100 dark:bg-neutral-800 text-xs font-bold text-neutral-800 dark:text-white px-3 py-2 rounded-xl outline-none border-none cursor-pointer"
              >
                <option value="KO">한국어</option>
                <option value="EN">English</option>
                <option value="JP">日本語</option>
                <option value="ZH">中文</option>
              </select>
            </div>

            {/* Theme Toggle */}
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
                  {theme === 'dark' ? <Moon className="w-5 h-5 text-indigo-400" /> : <Sun className="w-5 h-5 text-amber-500" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t('화면 테마')}</div>
                  <div className="text-xs text-neutral-400">{t('다크모드 및 라이트모드 변경')}</div>
                </div>
              </div>
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 text-xs font-bold rounded-xl text-neutral-800 dark:text-neutral-200"
              >
                {theme === 'dark' ? t('다크 모드') : t('라이트 모드')}
              </button>
            </div>

          </div>
        </section>

        {/* Security & Account */}
        <section className="space-y-3">
          <h3 className="text-xs font-bold text-neutral-400 uppercase tracking-wider px-1">{t('계정 및 보안')}</h3>
          
          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200/60 dark:border-neutral-800 overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800">
            <div className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-neutral-100 dark:bg-neutral-800 rounded-xl">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{t('권한 등급')}</div>
                  <div className="text-xs text-neutral-400">{t('최고 보안 접근 권한')}</div>
                </div>
              </div>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">Level {appUser?.permission_level || 99}</span>
            </div>
          </div>
        </section>

        {/* Logout Button */}
        <button
          onClick={handleLogout}
          className="w-full py-4 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 border border-red-500/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          {t('안전하게 로그아웃')}
        </button>

      </main>
    </div>
  );
}
