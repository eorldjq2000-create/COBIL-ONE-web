'use client';

import React from 'react';
import { ShieldAlert, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useKillSwitches } from '@/hooks/useKillSwitches';
import { KillSwitchKey } from '@/lib/killSwitches';

const SWITCH_METADATA: Record<KillSwitchKey, { title: string; description: string }> = {
  codef_finance: {
    title: 'CODEF 금융/카드 연동 (codef_finance)',
    description: '카드 자동수집 및 계좌 실시간 스크래핑 긴급 제어',
  },
  popbill_tax: {
    title: '팝빌 세금계산서 (popbill_tax)',
    description: '홈택스 전자세금계산서/현금영수증 발행 및 조회',
  },
  ml_demand_sensing: {
    title: 'ML 수요 예측 센싱 (ml_demand_sensing)',
    description: 'SCM/재고 인공지능 수요 예측 파이프라인',
  },
  dhl_tracking: {
    title: 'DHL 배송 추적 (dhl_tracking)',
    description: '국제 화물 및 물류 배송 상태 실시간 추적',
  },
  document_ai_ocr: {
    title: 'Document AI OCR (document_ai_ocr)',
    description: '영수증 및 송장 광학 문자 인식 엔진',
  },
  public_api: {
    title: '공개 API (public_api)',
    description: '외부 연동용 공개 REST API 엔드포인트 긴급 제어',
  },
  customer_webhook: {
    title: '고객 웹훅 발송 (customer_webhook)',
    description: '고객 등록 엔드포인트로의 이벤트 웹훅 발송 긴급 제어',
  },
  parcel_issue: {
    title: '택배 송장 발행',
    description: '끄면 모든 회사의 택배 송장 발행이 즉시 멈춥니다(추적·조회는 계속).',
  },
};

export default function KillSwitchPanel() {
  const { loading, updatingKey, exists, switches, updateSwitch } = useKillSwitches();

  const handleToggle = (key: KillSwitchKey) => {
    const currentState = switches[key];
    const nextState = !currentState;
    const actionLabel = nextState ? '운영' : '차단';
    const confirmed = window.confirm(
      `[긴급 경고] ${SWITCH_METADATA[key].title} 스위치를 "${actionLabel}" 상태로 변경하시겠습니까?`
    );
    if (confirmed) {
      updateSwitch(key, nextState);
    }
  };

  return (
    <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl shadow-blue-900/5 dark:shadow-black/20 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-rose-500" />
            시스템 API 긴급차단 스위치 (Kill Switch)
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            외부 API 장애나 비용 폭증 시 즉각 기능을 차단합니다. 차단 시 고객 앱 서버에서 해당 호출이 원천 거부됩니다.
          </p>
        </div>
      </div>

      {!exists && !loading && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 p-3.5 rounded-2xl flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="text-xs text-rose-700 dark:text-rose-300 font-medium">
            <strong>문서 없음 — 고객 앱 서버는 CODEF 를 차단 중</strong>
            <p className="text-[11px] text-rose-600/80 dark:text-rose-400/80 mt-0.5">
              System_Config/MasterAPIs 문서가 존재하지 않아 안전을 위해 차단 상태로 동작 중입니다. 스위치를 변경하면 문서가 생성됩니다.
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-neutral-400 animate-pulse">긴급차단 상태 확인 중...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400">
                <th className="py-2.5 px-3">연동 서비스</th>
                <th className="py-2.5 px-3">현재 상태</th>
                <th className="py-2.5 px-3 text-right">제어</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
              {(Object.keys(SWITCH_METADATA) as KillSwitchKey[]).map((key) => {
                const isOperating = switches[key];
                const meta = SWITCH_METADATA[key];
                const isUpdating = updatingKey === key;

                return (
                  <tr key={key} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-neutral-800 dark:text-neutral-200">{meta.title}</div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">{meta.description}</div>
                    </td>
                    <td className="py-3 px-3">
                      {isOperating ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5" /> 운영 중
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          <XCircle className="w-3.5 h-3.5" /> 긴급 차단
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => handleToggle(key)}
                        disabled={isUpdating}
                        className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all disabled:opacity-50 ${
                          isOperating
                            ? 'bg-rose-500/10 text-rose-600 hover:bg-rose-500 hover:text-white border border-rose-200 dark:border-rose-800'
                            : 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500 hover:text-white border border-emerald-200 dark:border-emerald-800'
                        }`}
                      >
                        {isUpdating ? '변경 중...' : isOperating ? '차단하기' : '운영하기'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
