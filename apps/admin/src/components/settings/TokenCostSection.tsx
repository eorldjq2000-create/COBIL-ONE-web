"use client";

import React, { useState, useEffect } from 'react';

export function TokenCostSection() {
  const [cost, setCost] = useState<string>('');
  const [defaultCost, setDefaultCost] = useState<number>(10);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch('/api/v2/operator/platform-settings', { credentials: 'same-origin' });
        if (res.ok) {
          const data = await res.json();
          const setting = data?.settings?.['token_cost.ai_execute'];
          if (!ignore) {
            if (setting?.value != null) setCost(String(setting.value));
            if (setting?.default != null) setDefaultCost(setting.default);
          }
        }
      } catch {
        // ignore load errors
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    load();
    return () => { ignore = true; };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/v2/operator/platform-settings', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'token_cost.ai_execute', value: Number(cost) }),
      });
      if (res.ok) {
        setMessage({ text: '저장했습니다', isError: false });
      } else {
        if (res.status === 401 || res.status === 403) {
          setMessage({ text: '권한이 없습니다', isError: true });
        } else if (res.status === 400) {
          setMessage({ text: '1~1000 사이 정수만 됩니다', isError: true });
        } else {
          setMessage({ text: '잠시 후 다시 시도해 주세요', isError: true });
        }
      }
    } catch {
      setMessage({ text: '잠시 후 다시 시도해 주세요', isError: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-6 border-t border-purple-200 dark:border-purple-800 space-y-4">
      <h3 className="text-md font-bold text-purple-900 dark:text-purple-300">AI 호출 토큰 단가 (운영자 전역)</h3>
      <div className="bg-purple-50/50 dark:bg-purple-950/20 p-4 rounded-xl border border-purple-200 dark:border-purple-800 space-y-3">
        <div className="space-y-1">
          <label htmlFor="token-cost-ai-execute" className="text-xs font-bold text-purple-700 dark:text-purple-300 block">
            AI 호출 1회당 토큰
          </label>
          <div className="flex items-center gap-3">
            <input
              id="token-cost-ai-execute"
              type="number"
              min="1"
              max="1000"
              placeholder={String(defaultCost)}
              value={cost}
              disabled={loading}
              onChange={(e) => setCost(e.target.value)}
              className="w-48 p-2 text-sm border rounded-lg font-mono font-bold bg-white dark:bg-black"
            />
            <button
              onClick={handleSave}
              disabled={saving || loading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-sm disabled:opacity-50"
            >
              {saving ? '저장 중...' : '토큰 단가 저장'}
            </button>
          </div>
        </div>
        {message && (
          <div className={`text-xs font-bold ${message.isError ? 'text-red-600' : 'text-emerald-600'}`}>
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
}

export default TokenCostSection;
