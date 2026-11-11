"use client";

import React, { useState, useEffect } from 'react';

const ROWS = [
  { key: 'billing.module_price_core', label: '기본' },
  { key: 'billing.module_price_scm', label: 'SCM·물류' },
  { key: 'billing.module_price_production', label: '생산' },
  { key: 'billing.module_price_sales', label: '영업·구매' },
  { key: 'billing.module_price_finance', label: '회계·세무' },
  { key: 'billing.module_price_hr', label: '인사·급여' },
  { key: 'billing.module_price_approval', label: '전자결재' },
  { key: 'billing.module_price_qms', label: '품질' },
] as const;

export function ModulePriceSection() {
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [defaults, setDefaults] = useState<Record<string, number>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await fetch('/api/v2/operator/platform-settings', { credentials: 'same-origin' });
        if (res.ok) {
          const data = await res.json();
          if (!ignore) {
            const nextCosts: Record<string, string> = {};
            const nextDefaults: Record<string, number> = {};
            for (const row of ROWS) {
              const setting = data?.settings?.[row.key];
              const val = setting?.value ?? setting?.default;
              if (val != null) nextCosts[row.key] = String(val);
              if (setting?.default != null) nextDefaults[row.key] = setting.default;
            }
            setCosts(nextCosts);
            setDefaults(nextDefaults);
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

  const handleSave = async (key: string) => {
    setSavingKey(key);
    setMessages((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      const res = await fetch('/api/v2/operator/platform-settings', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value: Number(costs[key]) }),
      });
      if (res.ok) {
        setMessages((prev) => ({ ...prev, [key]: '저장했습니다' }));
      } else {
        if (res.status === 401 || res.status === 403) {
          setMessages((prev) => ({ ...prev, [key]: '권한이 없습니다' }));
        } else if (res.status === 400) {
          setMessages((prev) => ({ ...prev, [key]: '0~10,000,000 사이 정수만 됩니다' }));
        } else {
          setMessages((prev) => ({ ...prev, [key]: '잠시 후 다시 시도해 주세요' }));
        }
      }
    } catch {
      setMessages((prev) => ({ ...prev, [key]: '잠시 후 다시 시도해 주세요' }));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="pt-6 border-t border-purple-200 dark:border-purple-800 space-y-4">
      <h3 className="text-md font-bold text-purple-900 dark:text-purple-300">모듈 월 가격 (v2 견적 기준, 원)</h3>
      <div className="bg-purple-50/50 dark:bg-purple-950/20 p-4 rounded-xl border border-purple-200 dark:border-purple-800 space-y-4">
        {ROWS.map((row) => {
          const id = `module-price-${row.key.replace(/\./g, '-')}`;
          const msg = messages[row.key];
          const isError = msg && msg !== '저장했습니다';
          return (
            <div key={row.key} className="space-y-1">
              <label htmlFor={id} className="text-xs font-bold text-purple-700 dark:text-purple-300 block">
                {row.label}
              </label>
              <div className="flex items-center gap-3">
                <input
                  id={id}
                  aria-label={`${row.label} 월 가격`}
                  type="number"
                  min="0"
                  max="10000000"
                  placeholder={String(defaults[row.key] ?? '')}
                  value={costs[row.key] ?? ''}
                  disabled={loading}
                  onChange={(e) => setCosts((prev) => ({ ...prev, [row.key]: e.target.value }))}
                  className="w-48 p-2 text-sm border rounded-lg font-mono font-bold bg-white dark:bg-black"
                />
                <button
                  aria-label={`${row.label} 월 가격 저장`}
                  onClick={() => handleSave(row.key)}
                  disabled={savingKey === row.key || loading}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-sm disabled:opacity-50"
                >
                  {savingKey === row.key ? '저장 중...' : '저장'}
                </button>
              </div>
              {msg && (
                <div className={`text-xs font-bold ${isError ? 'text-red-600' : 'text-emerald-600'}`}>
                  {msg}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default ModulePriceSection;
