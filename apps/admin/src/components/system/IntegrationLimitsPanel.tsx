'use client';

import React, { useState, useEffect } from 'react';
import { Sliders, Check } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'sonner';

interface LimitsState {
  public_api_max_keys: number;
  public_api_daily_requests: number;
  public_api_daily_reads: number;
  public_api_per_minute: number;
  public_api_max_key_days: number;
  webhook_max_endpoints: number;
}

const DEFAULT_LIMITS: LimitsState = {
  public_api_max_keys: 2,
  public_api_daily_requests: 300,
  public_api_daily_reads: 3000,
  public_api_per_minute: 60,
  public_api_max_key_days: 365,
  webhook_max_endpoints: 3,
};

const LIMIT_CONFIGS: Array<{
  key: keyof LimitsState;
  label: string;
  min: number;
  max: number;
  unit: string;
}> = [
  { key: 'public_api_max_keys', label: '회사당 활성 API 키', min: 1, max: 10, unit: '개 (1~10)' },
  { key: 'public_api_daily_requests', label: '키당 하루 요청 한도', min: 50, max: 100000, unit: '회 (50~100,000)' },
  { key: 'public_api_daily_reads', label: '키당 하루 문서 읽기', min: 500, max: 1000000, unit: '회 (500~1,000,000)' },
  { key: 'public_api_per_minute', label: '키당 분당 요청 한도', min: 10, max: 600, unit: '회 (10~600)' },
  { key: 'public_api_max_key_days', label: '키 최대 유효기간', min: 30, max: 730, unit: '일 (30~730)' },
  { key: 'webhook_max_endpoints', label: '회사당 웹훅 엔드포인트', min: 1, max: 10, unit: '개 (1~10)' },
];

export default function IntegrationLimitsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [limits, setLimits] = useState<LimitsState>(DEFAULT_LIMITS);

  useEffect(() => {
    async function loadConfig() {
      try {
        setLoading(true);
        const auth = getAuth();
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;

        const res = await fetch('/api/admin/system-config?docId=global_apis', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setLimits((prev) => ({
            public_api_max_keys: typeof data.public_api_max_keys === 'number' ? data.public_api_max_keys : prev.public_api_max_keys,
            public_api_daily_requests: typeof data.public_api_daily_requests === 'number' ? data.public_api_daily_requests : prev.public_api_daily_requests,
            public_api_daily_reads: typeof data.public_api_daily_reads === 'number' ? data.public_api_daily_reads : prev.public_api_daily_reads,
            public_api_per_minute: typeof data.public_api_per_minute === 'number' ? data.public_api_per_minute : prev.public_api_per_minute,
            public_api_max_key_days: typeof data.public_api_max_key_days === 'number' ? data.public_api_max_key_days : prev.public_api_max_key_days,
            webhook_max_endpoints: typeof data.webhook_max_endpoints === 'number' ? data.webhook_max_endpoints : prev.webhook_max_endpoints,
          }));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadConfig();
  }, []);

  const handleChange = (key: keyof LimitsState, val: string) => {
    const num = parseInt(val, 10);
    setLimits((prev) => ({ ...prev, [key]: Number.isNaN(num) ? 0 : num }));
  };

  const handleSave = async () => {
    for (const conf of LIMIT_CONFIGS) {
      const val = limits[conf.key];
      if (!Number.isInteger(val) || val < conf.min || val > conf.max) {
        toast.error(`${conf.label} 값은 ${conf.min}~${conf.max} 사이의 정수여야 합니다.`);
        return;
      }
    }

    try {
      setSaving(true);
      const auth = getAuth();
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error('인증 토큰이 없습니다.');
        return;
      }

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          docId: 'global_apis',
          ...limits,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '한도 설정 저장에 실패했습니다.');
      }

      toast.success('공개 API 및 웹훅 기본 한도가 성공적으로 저장되었습니다.');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || '저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl shadow-blue-900/5 dark:shadow-black/20 space-y-5">
      <div>
        <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
          <Sliders className="w-5 h-5 text-blue-500" />
          공개 API 및 웹훅 기본 한도 설정
        </h2>
        <p className="text-xs text-neutral-500 mt-1">
          외부 연동용 공개 REST API 키 발급 한도 및 이벤트 웹훅 엔드포인트 기본 한도 초기값을 설정합니다.
        </p>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-neutral-400 animate-pulse">연동 한도 설정 불러오는 중...</div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {LIMIT_CONFIGS.map((conf) => (
              <div key={conf.key} className="bg-white/60 dark:bg-neutral-900/60 p-4 rounded-2xl border border-neutral-200/50 dark:border-neutral-800 space-y-2">
                <label htmlFor={`limit-input-${conf.key}`} className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                  {conf.label} ({conf.unit})
                </label>
                <input
                  id={`limit-input-${conf.key}`}
                  type="number"
                  min={conf.min}
                  max={conf.max}
                  value={limits[conf.key]}
                  onChange={(e) => handleChange(conf.key, e.target.value)}
                  className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl py-2 px-3 text-xs focus:ring-2 focus:ring-blue-500 text-neutral-900 dark:text-white"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-all shadow-md disabled:opacity-50 flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? '저장 중...' : '연동 기본 한도 저장'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
