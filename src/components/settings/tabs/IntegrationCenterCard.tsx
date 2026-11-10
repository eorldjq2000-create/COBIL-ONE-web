import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch, V2Error } from '@/lib/v2/client';
import { IntegrationRow, IntegrationState } from '@/lib/integrations/integrationStatus';
import { CarrierContractCard } from '@/components/settings/parcel/CarrierContractCard';

function getIntegrationName(id: string, t: (k: string) => string): string {
  switch (id) {
    case 'parcel': return t('국내 택배 배송조회');
    case 'dhl': return t('DHL 해외 배송');
    case 'fedex': return t('FedEx 해외 배송');
    case 'codef_card': return t('CODEF 법인카드 자동수집');
    case 'tax_invoice': return t('전자세금계산서');
    case 'hometax': return t('홈택스 연동');
    case 'bank': return t('은행 거래내역');
    case 'edi': return t('거래처 EDI');
    case 'webhook': return t('고객사 웹훅 (Webhook)');
    case 'public_api': return t('공개 REST API');
    case 'export': return t('데이터 백업 내보내기');
    case 'backup': return t('시스템 일일 자동 백업');
    default: return id;
  }
}

function getStateBadge(state: IntegrationState, t: (k: string) => string) {
  switch (state) {
    case 'CONNECTED':
      return {
        label: t('연결됨'),
        className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
      };
    case 'MANUAL':
      return {
        label: t('수동'),
        className: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
      };
    case 'NOT_CONNECTED':
      return {
        label: t('미연결'),
        className: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border-amber-200 dark:border-amber-800',
      };
    case 'PREPARING':
      return {
        label: t('준비 중'),
        className: 'bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400 border-sky-200 dark:border-sky-800',
      };
  }
}

function getIntegrationDetail(detail: string, t: (k: string) => string): string {
  switch (detail) {
    case '글로벌 API 키 연결됨': return t('글로벌 API 키 연결됨');
    case '운영자 설정 필요': return t('운영자 설정 필요');
    case '회사 API 키 연결됨': return t('회사 API 키 연결됨');
    case 'API 키 등록 필요': return t('API 키 등록 필요');
    case 'CODEF 카드사 연동됨': return t('CODEF 카드사 연동됨');
    case '카드사 연결 필요': return t('카드사 연결 필요');
    case '회사 설정에서 켜기': return t('회사 설정에서 켜기');
    case '대장 등록 — 국세청 미전송, 자동 발행 준비 중': return t('대장 등록 — 국세청 미전송, 자동 발행 준비 중');
    case '팝빌 자동 발행 연결됨': return t('팝빌 자동 발행 연결됨');
    case '팝빌 시험 모드 — 국세청 미전송': return t('팝빌 시험 모드 — 국세청 미전송');
    case '모의 발행만 가능 — 국세청 미전송': return t('모의 발행만 가능 — 국세청 미전송');
    case '합계표 엑셀 업로드': return t('합계표 엑셀 업로드');
    case '엑셀 업로드': return t('엑셀 업로드');
    case '포털 양식': return t('포털 양식');
    case '중계 서버 자동 전송': return t('중계 서버 자동 전송');
    case '거래처 등록 필요': return t('거래처 등록 필요');
    case '개발 중 — 파트너사 연동 준비 중': return t('개발 중 — 파트너사 연동 준비 중');
    case '개발 중 — REST API 릴리즈 예정': return t('개발 중 — REST API 릴리즈 예정');
    case '유료 요금제에서 사용 가능': return t('유료 요금제에서 사용 가능');
    case 'API 키 발급 필요': return t('API 키 발급 필요');
    case 'API 키 사용 중': return t('API 키 사용 중');
    case '엔드포인트 등록 필요': return t('엔드포인트 등록 필요');
    case '전송 실패 — 확인 필요': return t('전송 실패 — 확인 필요');
    case '엔드포인트 연결됨': return t('엔드포인트 연결됨');
    case '설정 > 데이터 내보내기': return t('설정 > 데이터 내보내기');
    case '자동 스냅샷 백업 켜짐': return t('자동 스냅샷 백업 켜짐');
    default: return detail;
  }
}

export default function IntegrationCenterCard() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;

  const [rows, setRows] = useState<IntegrationRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [forbidden, setForbidden] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;
    async function loadStatus() {
      if (!companyCode) {
        if (mounted) setLoading(false);
        return;
      }
      try {
        const data = await v2Fetch<{
          settings: Array<{ setting_key: string; value: any }>;
        }>('/api/v2/operations/settings', {
          companyId: companyCode,
        });
        const setting = data?.settings?.find((s) => s.setting_key === 'integrations');
        if (mounted && setting?.value) {
          const val = setting.value as { rows?: IntegrationRow[] };
          if (Array.isArray(val.rows)) {
            setRows(val.rows);
          }
        }
      } catch (err: unknown) {
        if (err instanceof V2Error && err.status === 403) {
          if (mounted) setForbidden(true);
          return;
        }
        console.error('[IntegrationCenterCard] Failed to fetch integration status:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadStatus();
    return () => {
      mounted = false;
    };
  }, [companyCode]);

  if (forbidden) return null;

  return (
    <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {t('연동 센터')}
        </h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
          {t('외부 서비스 및 데이터 연동 현황을 한눈에 확인합니다. (비밀값 미노출)')}
        </p>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {t('연동 현황을 불러오는 중...')}
        </div>
      ) : (
        <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-700 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
              <tr>
                <th className="px-3 py-2.5 font-medium">{t('연동 항목')}</th>
                <th className="px-3 py-2.5 font-medium w-24">{t('상태')}</th>
                <th className="px-3 py-2.5 font-medium">{t('상세')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700/60 text-zinc-800 dark:text-zinc-200">
              {rows.map((row) => {
                const badge = getStateBadge(row.state, t);
                const name = getIntegrationName(row.id, t);
                const detail = getIntegrationDetail(row.detail, t);
                return (
                  <tr key={row.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/50">
                    <td className="px-3 py-2.5 font-medium text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {name}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${badge.className}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-zinc-600 dark:text-zinc-400">
                      {detail}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!loading && <CarrierContractCard summary={rows.find((row) => row.id === 'parcel')?.parcel ?? null} />}
    </div>
  );
}
