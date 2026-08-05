'use client';

import React, { useState } from 'react';
import { SyncStatus } from '@/lib/external-apis/apiProxy';

interface AutoTranslateBadgeProps {
  text: string;
  sourceLang?: string;
  targetLang?: string;
  className?: string;
}

export function AutoTranslateBadge({
  text,
  sourceLang = 'ko',
  targetLang = 'en',
  className = '',
}: AutoTranslateBadgeProps) {
  const [translated, setTranslated] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');

  const handleTranslate = async () => {
    if (!text || loading) return;
    setLoading(true);
    try {
      const res = await fetch('/api/external-apis/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, sourceLang, targetLang }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setTranslated(json.data.translatedText);
        setSyncStatus(json.syncStatus);
      }
    } catch {
      setSyncStatus('MOCK_ACTIVE');
      setTranslated(`[En: ${text}]`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`inline-flex items-center gap-1.5 text-xs ${className}`}>
      <span className="text-slate-200">{translated || text}</span>
      <button
        onClick={handleTranslate}
        disabled={loading}
        title="DeepL / Papago i18n Auto Translate"
        className="px-1.5 py-0.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-blue-400 rounded border border-slate-700 text-[10px] transition-colors"
      >
        {loading ? '...' : translated ? '🌐 ' + targetLang.toUpperCase() : '🌐 i18n'}
      </button>

      {translated && (
        <span
          className={`px-1 py-0.2 text-[8px] font-mono rounded ${
            syncStatus === 'SYNCED' ? 'bg-emerald-950 text-emerald-400' : 'bg-indigo-950 text-indigo-400'
          }`}
        >
          {syncStatus === 'SYNCED' ? 'DeepL' : 'i18n Engine'}
        </span>
      )}
    </div>
  );
}
