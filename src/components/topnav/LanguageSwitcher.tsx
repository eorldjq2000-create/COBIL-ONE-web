"use client";

import React from 'react';
import GooDropdown from '@/components/ui/GooDropdown';
import { Globe } from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';
import { useLanguage, Language } from '@/contexts/LanguageContext';

export default function LanguageSwitcher() {
  const { lang, setLang } = useLanguage();

  const router = useRouter();
  const pathname = usePathname();
  
  const segments = pathname.split('/');
  const currentLang = segments[1]?.toUpperCase() || 'KO';

  const langOptions = [
    { label: '🇰🇷 한국어 (KO)', value: 'KO' },
    { label: '🇺🇸 English (EN)', value: 'EN' },
    { label: '🇯🇵 日本語 (JA)', value: 'JA' },
    { label: '🇨🇳 中文 (ZH)', value: 'ZH' },
  ];

  const handleLanguageChange = (val: string) => {
    const newLocale = val.toLowerCase();
    const contextLang = val === 'JA' ? 'JP' : val;
    
    setLang(contextLang as Language);
    
    // Set cookie
    document.cookie = `NEXT_LOCALE=${newLocale}; path=/; max-age=31536000`;
    
    // Replace the locale in the pathname
    const newSegments = [...segments];
    if (['ko', 'en', 'ja', 'zh'].includes(newSegments[1]?.toLowerCase())) {
        newSegments[1] = newLocale;
    } else {
        newSegments.splice(1, 0, newLocale);
    }
    
    router.push(newSegments.join('/'));
  };

  return (
    <div className="flex items-center gap-1">
      <Globe className="w-3.5 h-3.5 text-gray-400" />
      <GooDropdown
        options={langOptions}
        value={currentLang}
        onChange={handleLanguageChange}
        width={140}
      />
    </div>
  );
}
