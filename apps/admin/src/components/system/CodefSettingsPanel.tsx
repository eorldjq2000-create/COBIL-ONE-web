'use client';

import React, { useState, useEffect } from 'react';
import { CreditCard, Key, ShieldCheck, Check } from 'lucide-react';
import { getAuth } from 'firebase/auth';
import { toast } from 'sonner';

export default function CodefSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [codefEnv, setCodefEnv] = useState<'sandbox' | 'demo' | 'production'>('sandbox');
  const [dailyLimit, setDailyLimit] = useState<number>(10);
  const [publicKeyInput, setPublicKeyInput] = useState<string>('');
  const [hasPublicKey, setHasPublicKey] = useState<boolean>(false);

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
          if (data.codef_env) setCodefEnv(data.codef_env);
          if (typeof data.codef_card_daily_sync_limit === 'number') {
            setDailyLimit(data.codef_card_daily_sync_limit);
          }
          if (data.codef_public_key?.hasValue || typeof data.codef_public_key === 'string') {
            setHasPublicKey(true);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadConfig();
  }, []);

  const handleSave = async () => {
    if (dailyLimit < 1 || dailyLimit > 100 || !Number.isInteger(dailyLimit)) {
      toast.error('일일 한도는 1에서 100 사이의 정수여야 합니다.');
      return;
    }
    if (publicKeyInput.trim().length > 4000) {
      toast.error('공개키 길이는 최대 4000자까지 가능합니다.');
      return;
    }

    try {
      setSaving(true);
      const auth = getAuth();
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error('인증 토큰이 없습니다.');
        return;
      }

      const payload: Record<string, any> = {
        docId: 'global_apis',
        codef_env: codefEnv,
        codef_card_daily_sync_limit: Number(dailyLimit),
      };

      if (publicKeyInput.trim().length > 0) {
        payload.codef_public_key = publicKeyInput.trim();
      }

      const res = await fetch('/api/admin/system-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '설정 저장에 실패했습니다.');
      }

      if (publicKeyInput.trim().length > 0) {
        setHasPublicKey(true);
        setPublicKeyInput('');
      }

      toast.success('CODEF 전역 설정이 성공적으로 저장되었습니다.');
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
          <CreditCard className="w-5 h-5 text-indigo-500" />
          CODEF 카드 연동 전역 인프라 설정
        </h2>
        <p className="text-xs text-neutral-500 mt-1">
          고객 앱 전역에서 공통으로 참조하는 CODEF 게이트웨이 환경, 일일 동기화 한도 및 보안 공개키를 설정합니다.
        </p>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-neutral-400 animate-pulse">CODEF 설정 불러오는 중...</div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white/60 dark:bg-neutral-900/60 p-4 rounded-2xl border border-neutral-200/50 dark:border-neutral-800 space-y-2">
              <label htmlFor="codef-env-select" className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                게이트웨이 환경 (codef_env)
              </label>
              <select
                id="codef-env-select"
                value={codefEnv}
                onChange={(e) => setCodefEnv(e.target.value as any)}
                className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl py-2 px-3 text-xs focus:ring-2 focus:ring-blue-500 text-neutral-900 dark:text-white"
              >
                <option value="sandbox">샌드박스 (sandbox) - 테스트 데이터 모의 수집</option>
                <option value="demo">데모 (demo) - 테스트베드 실스크래핑</option>
                <option value="production">운영 (production) - 실서비스 전 카드사 수집</option>
              </select>
            </div>

            <div className="bg-white/60 dark:bg-neutral-900/60 p-4 rounded-2xl border border-neutral-200/50 dark:border-neutral-800 space-y-2">
              <label htmlFor="codef-limit-input" className="text-xs font-bold text-neutral-700 dark:text-neutral-300 block">
                카드 일일 수집 한도 (codef_card_daily_sync_limit: 1~100회)
              </label>
              <input
                id="codef-limit-input"
                type="number"
                min={1}
                max={100}
                value={dailyLimit}
                onChange={(e) => setDailyLimit(parseInt(e.target.value, 10) || 0)}
                className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl py-2 px-3 text-xs focus:ring-2 focus:ring-blue-500 text-neutral-900 dark:text-white"
              />
            </div>
          </div>

          <div className="bg-white/60 dark:bg-neutral-900/60 p-4 rounded-2xl border border-neutral-200/50 dark:border-neutral-800 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="codef-public-key" className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-indigo-500" />
                CODEF RSA 공개키 (codef_public_key)
              </label>
              {hasPublicKey && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  <ShieldCheck className="w-3.5 h-3.5" /> 등록됨
                </span>
              )}
            </div>
            <textarea
              id="codef-public-key"
              rows={3}
              placeholder={hasPublicKey ? '새 RSA 공개키 입력 시 기존 키를 대체합니다 (최대 4000자)' : 'CODEF RSA Public Key (최대 4000자)'}
              value={publicKeyInput}
              onChange={(e) => setPublicKeyInput(e.target.value)}
              className="w-full bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3 text-xs focus:ring-2 focus:ring-blue-500 text-neutral-900 dark:text-white resize-none font-mono"
            />
          </div>

          <div className="flex justify-end">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition-all shadow-md disabled:opacity-50 flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              {saving ? '저장 중...' : 'CODEF 인프라 설정 저장'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
