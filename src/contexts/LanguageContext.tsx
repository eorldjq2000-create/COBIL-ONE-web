"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'KO' | 'EN' | 'JP' | 'ZH';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
  formatCurrency: (amount: unknown) => string;
}

import ko from '../locales/ko.json';
import en from '../locales/en.json';
import ja from '../locales/ja.json';
import zh from '../locales/zh.json';

export const translations: Record<Language, any> = {
  KO: ko,
  EN: en,
  JP: ja,
  ZH: zh,
};

const LanguageContext = createContext<LanguageContextType>({
  lang: 'KO',
  setLang: () => {},
  t: (key: string) => key,
  formatCurrency: (amount: number) => String(amount),
});

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [lang, setLangState] = useState<Language>('KO');

  useEffect(() => {
    const path = window.location.pathname;
    const segments = path.split('/');
    const rawSegment = segments[1]?.toLowerCase();
    const urlLang = (rawSegment === 'ja' ? 'JP' : rawSegment?.toUpperCase()) as Language;

    if (urlLang && ['KO', 'EN', 'JP', 'ZH'].includes(urlLang)) {
      setLangState(urlLang);
      localStorage.setItem('app_lang', urlLang);
    } else {
      const saved = localStorage.getItem('app_lang') as Language;
      if (saved && ['KO', 'EN', 'JP', 'ZH'].includes(saved)) {
        setLangState(saved);
      }
    }
  }, []);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    localStorage.setItem('app_lang', newLang);
  };

  const t = (key: string): string => {
    const getNestedValue = (obj: any, path: string) => {
      if (!obj) return undefined;
      return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    };

    let translated = translations[lang][key];
    if (translated === undefined) translated = translations['KO'][key];

    if (translated === undefined) {
      translated = getNestedValue(translations[lang], key) || getNestedValue(translations['KO'], key);
    }

    if (typeof translated === 'string') return translated;
    
    return key;
  };

  const formatCurrency = (amount: unknown): string => {
    let numericAmount: number;

    if (typeof amount === 'number') {
      numericAmount = amount;
    } else if (typeof amount === 'string') {
      const sanitized = amount.replace(/[^0-9.-]+/g, '');
      numericAmount = Number(sanitized);
    } else {
      numericAmount = 0;
    }

    const safeAmount = Number.isNaN(numericAmount) ? 0 : numericAmount;

    const config: Record<Language, { suffix: string }> = {
      KO: { suffix: ' 원' },
      EN: { suffix: ' Won' },
      JP: { suffix: ' ウォン' },
      ZH: { suffix: ' 韩元' },
    };
    const { suffix } = config[lang] || config.KO;
    const formattedNum = new Intl.NumberFormat('en-US', { style: 'decimal', maximumFractionDigits: 0 }).format(safeAmount);
    return `${formattedNum}${suffix}`;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, formatCurrency }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
