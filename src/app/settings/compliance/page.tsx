"use client";

import React, { useState } from 'react';
import { Shield, AlertTriangle, CheckCircle, Save, Gavel } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { useLanguage } from "@/contexts/LanguageContext";

interface ValidationResult {
  level: 'HARD_BLOCK' | 'SOFT_WARN' | 'PASS';
  message: string;
  legalBasis: string;
}

export default function ComplianceSettingsPage() {
    const { t } = useLanguage();
  const [settings, setSettings] = useState({
    overtime_premium_rate: 0.5,
    candidate_retention_days: 1095,
  });

  const [companyPolicies] = useState({
    overtime_premium_rate: 0.6, // 사내 규정은 60% 합의
    candidate_retention_days: 180, // 사내 규정은 180일 파기
  });

  const [results, setResults] = useState<Record<string, ValidationResult> | null>(null);
  const [status, setStatus] = useState<'IDLE' | 'SAVING' | 'SUCCESS' | 'WARNING' | 'BLOCKED'>('IDLE');

  const handleSave = async () => {
    setStatus('SAVING');
    setResults(null);
    
    try {
      const res = await fetch('/api/settings/compliance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantSettings: settings, companyPolicies })
      });

      const data = await res.json();
      
      if (res.status === 403) {
        setStatus('BLOCKED');
      } else if (data.status === 'WARNING') {
        setStatus('WARNING');
      } else {
        setStatus('SUCCESS');
      }
      
      setResults(data.results);
    } catch (error) {
      console.error(error);
      setStatus('IDLE');
      alert("서버 연결에 실패했습니다.");
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8">
      <div className="flex items-center gap-3 border-b pb-6">
        <Shield className="w-8 h-8 text-indigo-600" />
        <div>
          <h1 className="text-3xl font-black text-gray-900 dark:text-white">{t('컴플라이언스 가드레일 (Compliance-as-Code)')}</h1>
          <p className="text-sm text-gray-500 mt-1">{t('테넌트 커스텀 취업규칙 설정 및 법적 의무 기반 다계층 검증 파이프라인')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Settings Form */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Gavel className="w-5 h-5 text-gray-600" />
                {t('HR 및 근태 관리 설정')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              
              <div className="space-y-2">
                <label className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('연장근로 가산율 (%)')}</label>
                <div className="flex items-center gap-2">
                  <input 
                    type="number" 
                    step="10"
                    value={settings.overtime_premium_rate * 100} 
                    onChange={e => setSettings({...settings, overtime_premium_rate: Number(e.target.value) / 100})}
                    className="flex-1 px-4 py-2 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700"
                  />
                  <span className="text-sm text-gray-500">%</span>
                </div>
                <p className="text-xs text-gray-500">{t('사내 기준:')}{(companyPolicies.overtime_premium_rate * 100).toFixed(0)}{t('% / 법정 하한선: 50%')}</p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-gray-700 dark:text-gray-300">{t('채용 탈락자 개인정보 보존 기한 (일)')}</label>
                <div className="flex items-center gap-2">
                  <input 
                    type="number" 
                    value={settings.candidate_retention_days} 
                    onChange={e => setSettings({...settings, candidate_retention_days: Number(e.target.value)})}
                    className="flex-1 px-4 py-2 border rounded-lg dark:bg-neutral-800 dark:border-neutral-700"
                  />
                  <span className="text-sm text-gray-500">{t('일')}</span>
                </div>
                <p className="text-xs text-gray-500">{t('사내 기준:')}{companyPolicies.candidate_retention_days}{t('일 / 법정 상한선: 1095일 (3년)')}</p>
              </div>

            </CardContent>
          </Card>

          <button 
            onClick={handleSave}
            disabled={status === 'SAVING'}
            className="w-full py-4 bg-gray-900 hover:bg-gray-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            {status === 'SAVING' ? '검증 중...' : '규칙 검증 및 저장'}
          </button>
        </div>

        {/* Validation Results (Traceable Verification) */}
        <div>
          <Card className="h-full bg-gray-50 dark:bg-neutral-900/50">
            <CardHeader>
              <CardTitle>{t('검증 파이프라인 리포트')}</CardTitle>
            </CardHeader>
            <CardContent>
              {status === 'IDLE' ? (
                <div className="text-center py-12 text-gray-400">
                  <Shield className="w-12 h-12 mx-auto mb-4 opacity-20" />
                  <p>{t('저장 버튼을 누르면 실시간 법무 검증이 시작됩니다.')}</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {status === 'BLOCKED' && (
                    <div className="p-4 bg-rose-100 dark:bg-rose-900/30 text-rose-800 dark:text-rose-400 rounded-lg flex gap-3 border border-rose-200 dark:border-rose-800/50">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <div>
                        <p className="font-bold">{t('저장 차단 (Hard Block)')}</p>
                        <p className="text-sm mt-1">{t('법정 의무 기준을 위반하는 설정이 포함되어 시스템에 저장할 수 없습니다.')}</p>
                      </div>
                    </div>
                  )}
                  {status === 'WARNING' && (
                    <div className="p-4 bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-400 rounded-lg flex gap-3 border border-amber-200 dark:border-amber-800/50">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <div>
                        <p className="font-bold">{t('승인 필요 (Soft Warn)')}</p>
                        <p className="text-sm mt-1">{t('법적 한계선은 통과했으나, 사내 취업규칙과 불일치하여 저장 시 추가 승인이 필요합니다.')}</p>
                      </div>
                    </div>
                  )}
                  {status === 'SUCCESS' && (
                    <div className="p-4 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-400 rounded-lg flex gap-3 border border-emerald-200 dark:border-emerald-800/50">
                      <CheckCircle className="w-5 h-5 shrink-0" />
                      <div>
                        <p className="font-bold">{t('완벽 준수 (All Clear)')}</p>
                        <p className="text-sm mt-1">{t('모든 법정 가이드라인과 사내 규정을 만족하여 안전하게 저장되었습니다.')}</p>
                      </div>
                    </div>
                  )}

                  <div className="mt-6 space-y-4">
                    {results && Object.entries(results).map(([key, res]) => (
                      <div key={key} className="p-3 border rounded-lg bg-white dark:bg-neutral-800 border-gray-200 dark:border-neutral-700">
                        <div className="flex justify-between items-start mb-2">
                          <span className="text-xs font-mono text-gray-500">{key}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            res.level === 'HARD_BLOCK' ? 'bg-rose-100 text-rose-700' : 
                            res.level === 'SOFT_WARN' ? 'bg-amber-100 text-amber-700' : 
                            'bg-emerald-100 text-emerald-700'
                          }`}>
                            {res.level}
                          </span>
                        </div>
                        <p className="text-sm text-gray-800 dark:text-gray-200">{res.message}</p>
                        <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-2 font-medium flex items-center gap-1">
                          <Gavel className="w-3 h-3" /> {res.legalBasis}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
