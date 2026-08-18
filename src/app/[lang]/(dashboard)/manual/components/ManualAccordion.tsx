"use client";

import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { SECTIONS } from '../manualData';
import { ManualSectionCard } from './ManualSectionCard';

export default function ManualAccordion() {
  const { t } = useLanguage();
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);

  const toggleSection = (id: string) => {
    setOpenSection(prev => prev === id ? null : id);
    setOpenItem(null);
  };

  const toggleItem = (key: string) => {
    setOpenItem(prev => prev === key ? null : key);
  };

  return (
    <div className="w-full max-w-2xl mx-auto p-6 pb-20 space-y-2">
      <header className="mb-6">
        <h1 className="text-2xl font-black flex items-center gap-3 text-gray-900 dark:text-white">
          <HelpCircle className="w-7 h-7 text-blue-500" /> {t('시스템 도움말')}
        </h1>
        <p className="text-sm text-gray-400 mt-1">{t('궁금한 항목을 클릭하면 세부 설명이 표시됩니다.')}</p>
      </header>

      {SECTIONS.map(section => (
        <ManualSectionCard
          key={section.id}
          section={section}
          isOpen={openSection === section.id}
          openItem={openItem}
          onToggleSection={toggleSection}
          onToggleItem={toggleItem}
          t={t}
        />
      ))}

      <div className="mt-6 p-5 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-900/40 text-center">
        <p className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-1">{t('해결이 안 되셨나요?')}</p>
        <p className="text-xs text-blue-600 dark:text-blue-400 mb-3">{t('고객센터로 문의하시면 빠르게 도와드리겠습니다.')}</p>
        <a href="/support" className="inline-block px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors">
          {t('고객센터 바로가기')}
        </a>
      </div>
    </div>
  );
}
