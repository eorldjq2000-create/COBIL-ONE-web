"use client";

import React, { useState } from 'react';
import GooDropdown from '@/components/ui/GooDropdown';
import { Globe } from 'lucide-react';

export default function LanguageSwitcher() {
  const [lang, setLang] = useState('KO');

  const langOptions = [
    { label: '🇰🇷 한국어 (KO)', value: 'KO' },
    { label: '🇺🇸 English (EN)', value: 'EN' },
    { label: '🇯🇵 日本語 (JP)', value: 'JP' },
    { label: '🇨🇳 中文 (ZH)', value: 'ZH' },
  ];

  return (
    <div className="flex items-center gap-1">
      <Globe className="w-3.5 h-3.5 text-gray-400" />
      <GooDropdown
        options={langOptions}
        value={lang}
        onChange={(val) => setLang(val)}
        width={140}
      />
    </div>
  );
}
