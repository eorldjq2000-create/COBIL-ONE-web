'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

export type EhsTabKey = 'risks' | 'inspections' | 'incidents' | 'reviews' | 'education';

interface EhsNavTabsProps {
  activeTab: EhsTabKey;
  onTabChange: (tab: EhsTabKey) => void;
}

export default function EhsNavTabs({ activeTab, onTabChange }: EhsNavTabsProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-wrap border-b border-border gap-2 text-sm">
      <button
        type="button"
        onClick={() => onTabChange('risks')}
        className={`pb-2.5 px-3 font-medium transition-colors border-b-2 ${
          activeTab === 'risks' ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t('위험성 평가')}
      </button>
      <button
        type="button"
        onClick={() => onTabChange('inspections')}
        className={`pb-2.5 px-3 font-medium transition-colors border-b-2 ${
          activeTab === 'inspections' ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t('안전점검')}
      </button>
      <button
        type="button"
        onClick={() => onTabChange('incidents')}
        className={`pb-2.5 px-3 font-medium transition-colors border-b-2 ${
          activeTab === 'incidents' ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t('아차사고·사고 보고')}
      </button>
      <button
        type="button"
        onClick={() => onTabChange('reviews')}
        className={`pb-2.5 px-3 font-medium transition-colors border-b-2 ${
          activeTab === 'reviews' ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t('반기 경영책임자 점검')}
      </button>
      <button
        type="button"
        onClick={() => onTabChange('education')}
        className={`pb-2.5 px-3 font-medium transition-colors border-b-2 ${
          activeTab === 'education' ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'
        }`}
      >
        {t('안전교육 이력')}
      </button>
    </div>
  );
}
