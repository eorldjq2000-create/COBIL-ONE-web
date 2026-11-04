"use client";

import React from 'react';
import { KeyRound, ArrowRight, CheckCircle2, XCircle } from 'lucide-react';
import { IntegrationSummary } from './overviewTypes';

interface IntegrationsCardProps {
  data?: IntegrationSummary;
  error?: string;
  onViewApiConfig?: () => void;
}

export default function IntegrationsCard({ data, error, onViewApiConfig }: IntegrationsCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <KeyRound className="w-4 h-4" /> 외부 API 연동 상태
        </h4>
        <p className="mt-3 text-xs text-neutral-500">연동 정보를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const apis = [
    {
      name: 'ML 수요 예측',
      enabled: Boolean(data?.ml_demand_sensing),
      desc: '공통 AI 수요 예측 모듈',
      configured: Boolean(data?.ml_demand_sensing),
    },
    {
      name: 'DHL 택배/물류',
      enabled: Boolean(data?.dhl?.enabled),
      desc: data?.dhl?.keyConfigured ? 'API Key 설정됨' : 'Key 미설정',
      configured: Boolean(data?.dhl?.keyConfigured),
    },
    {
      name: '팝빌 전자세금계산서',
      enabled: Boolean(data?.popbill?.enabled),
      desc: data?.popbill?.keyConfigured ? '인증 Key 설정됨' : '인증정보 미설정',
      configured: Boolean(data?.popbill?.keyConfigured),
    },
    {
      name: '코드에프 뱅킹/금융',
      enabled: Boolean(data?.codef?.enabled),
      desc: data?.codef?.clientIdConfigured ? 'Client ID 연동됨' : '계정 미연동',
      configured: Boolean(data?.codef?.clientIdConfigured),
    },
  ];

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">외부 API 연동 상태</h4>
          </div>
          {onViewApiConfig && (
            <button
              onClick={onViewApiConfig}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
            >
              설정 관리 <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {apis.map((api) => (
            <div
              key={api.name}
              className="flex items-center justify-between p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg border border-neutral-100 dark:border-neutral-800"
            >
              <div className="flex flex-col">
                <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {api.name}
                </span>
                <span className="text-[11px] text-neutral-400">{api.desc}</span>
              </div>
              <div className="flex items-center gap-1.5">
                {api.enabled ? (
                  <span className="text-[11px] font-bold text-green-600 dark:text-green-400 flex items-center gap-1 bg-green-50 dark:bg-green-950/40 px-2 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3 h-3" /> 연동중
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-neutral-400 flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full">
                    <XCircle className="w-3 h-3" /> 비활성
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
