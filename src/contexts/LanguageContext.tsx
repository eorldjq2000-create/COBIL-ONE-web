"use client";

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import ko from '../locales/ko.json';
import { getRouteLocale } from '@/utils/locale';

export type Language = 'KO' | 'EN' | 'JP' | 'ZH';

interface LanguageContextType {
  lang: Language;
  routeLang: string;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
  formatCurrency: (amount: unknown) => string;
}

const localeLoaders: Record<Language, () => Promise<{ default: any }>> = {
  KO: () => import('../locales/ko.json'),
  EN: () => import('../locales/en.json'),
  JP: () => import('../locales/ja.json'),
  ZH: () => import('../locales/zh.json'),
};

const LanguageContext = createContext<LanguageContextType>({
  lang: 'KO',
  routeLang: 'ko',
  setLang: () => {},
  t: (key: string) => key,
  formatCurrency: (amount: unknown) => String(amount ?? 0),
});

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [lang, setLangState] = useState<Language>('KO');
  const [loadedTranslations, setLoadedTranslations] = useState<Record<Language, any>>({
    KO: ko,
    EN: null,
    JP: null,
    ZH: null,
  });

  const loadedRef = useRef(loadedTranslations);
  loadedRef.current = loadedTranslations;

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

  useEffect(() => {
    if (lang === 'KO' || loadedRef.current[lang]) return;

    let isMounted = true;
    const loader = localeLoaders[lang];
    if (loader) {
      loader().then((module) => {
        if (isMounted) {
          setLoadedTranslations((prev) => ({
            ...prev,
            [lang]: module.default,
          }));
        }
      }).catch((err) => {
        console.error(`Failed to load locale ${lang}:`, err);
      });
    }

    return () => {
      isMounted = false;
    };
  }, [lang]);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    localStorage.setItem('app_lang', newLang);
  };

  const t = (key: string): string => {
    const getNestedValue = (obj: any, path: string) => {
      if (!obj) return undefined;
      return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    };

    const currentDict = loadedTranslations[lang];
    let translated = currentDict ? currentDict[key] : undefined;

    if (translated === undefined) {
      translated = loadedTranslations['KO'][key];
    }

    if (translated === undefined && currentDict) {
      translated = getNestedValue(currentDict, key);
    }
    
    if (translated === undefined) {
      translated = getNestedValue(loadedTranslations['KO'], key);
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

  const routeLang = getRouteLocale(lang);

  return (
    <LanguageContext.Provider value={{ lang, routeLang, setLang, t, formatCurrency }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);

