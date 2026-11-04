"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Bot, Save, RefreshCw } from 'lucide-react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';

interface CompanyAiPolicyCardProps {
  company_code: string;
}

const AVAILABLE_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash' },
];

export default function CompanyAiPolicyCard({ company_code }: CompanyAiPolicyCardProps) {
  const [dailyCap, setDailyCap] = useState<number>(1000);
  const [monthlyCap, setMonthlyCap] = useState<string>('');
  const [maxInputChars, setMaxInputChars] = useState<number>(8000);
  const [allowedModels, setAllowedModels] = useState<string[]>(['gemini-2.5-flash', 'gemini-2.5-pro']);
  const [todayUsage, setTodayUsage] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const fetchPolicy = useCallback(async () => {
    if (!company_code) return;
    setIsLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`/api/admin/companies/${encodeURIComponent(company_code)}/ai-policy`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const p = data.policy || {};
        setDailyCap(typeof p.daily_token_cap_per_user === 'number' ? p.daily_token_cap_per_user : 1000);
        setMonthlyCap(typeof p.monthly_company_cap === 'number' ? String(p.monthly_company_cap) : '');
        setMaxInputChars(typeof p.max_input_chars === 'number' ? p.max_input_chars : 8000);
        if (Array.isArray(p.allowed_models) && p.allowed_models.length > 0) setAllowedModels(p.allowed_models);
        setTodayUsage(Number(data.today_usage) || 0);
      }
    } catch {
      toast.error('AI 정책을 불러오지 못했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [company_code]);

  useEffect(() => { fetchPolicy(); }, [fetchPolicy]);

  const toggleModel = (modelId: string) => {
    setAllowedModels((prev) => {
      if (prev.includes(modelId)) {
        if (prev.length <= 1) {
          toast.error('최소 1개 이상의 모델을 허용해야 합니다.');
          return prev;
        }
        return prev.filter((m) => m !== modelId);
      }
      return [...prev, modelId];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (allowedModels.length === 0) {
      toast.error('최소 1개 이상의 모델을 선택하세요.');
      return;
    }
    setIsSaving(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const payload: Record<string, any> = {
        daily_token_cap_per_user: Number(dailyCap),
        allowed_models: allowedModels,
        max_input_chars: Number(maxInputChars),
      };
      if (monthlyCap.trim() !== '') payload.monthly_company_cap = Number(monthlyCap);
      const res = await fetch(`/api/admin/companies/${encodeURIComponent(company_code)}/ai-policy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        toast.error('AI 정책 저장에 실패했습니다.');
        return;
      }
      toast.success('AI 정책이 저장되었습니다.');
      fetchPolicy();
    } catch {
      toast.error('AI 정책 저장 중 오류가 발생했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  const formattedUsage = new Intl.NumberFormat('ko-KR').format(todayUsage);

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200/70 dark:border-neutral-800 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-indigo-500" />
          <h3 className="font-semibold text-sm text-neutral-900 dark:text-neutral-100">AI 사용 정책</h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500">
            오늘 사용량: <strong className="text-neutral-800 dark:text-neutral-200">{formattedUsage} 토큰</strong>
          </span>
          <button type="button" onClick={fetchPolicy} disabled={isLoading} className="p-1 text-neutral-400 hover:text-neutral-600 disabled:opacity-50">
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">사원 1인당 일일 한도 (0 = 무제한)</label>
            <div className="flex items-center gap-2">
              <input type="number" min={0} max={10000000} value={dailyCap} onChange={(e) => setDailyCap(Math.max(0, parseInt(e.target.value, 10) || 0))} className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              <span className="text-neutral-500">토큰</span>
            </div>
          </div>
          <div>
            <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">회사 월간 한도 (비워두면 무제한)</label>
            <div className="flex items-center gap-2">
              <input type="number" min={0} max={100000000} placeholder="무제한" value={monthlyCap} onChange={(e) => setMonthlyCap(e.target.value)} className="w-full px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
              <span className="text-neutral-500">토큰</span>
            </div>
          </div>
        </div>

        <div>
          <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-1">입력 길이 상한</label>
          <div className="flex items-center gap-2">
            <input type="number" min={100} max={1000000} value={maxInputChars} onChange={(e) => setMaxInputChars(Math.max(100, parseInt(e.target.value, 10) || 100))} className="w-48 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-indigo-500" />
            <span className="text-neutral-500">자</span>
          </div>
        </div>

        <div>
          <label className="block font-medium text-neutral-700 dark:text-neutral-300 mb-2">허용 AI 모델 (최소 1개)</label>
          <div className="flex flex-wrap gap-3">
            {AVAILABLE_MODELS.map((m) => (
              <label key={m.id} className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" checked={allowedModels.includes(m.id)} onChange={() => toggleModel(m.id)} className="rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500" />
                <span className="text-neutral-700 dark:text-neutral-300">{m.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button type="submit" disabled={isLoading || isSaving} className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50">
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? '저장 중...' : '정책 저장'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
