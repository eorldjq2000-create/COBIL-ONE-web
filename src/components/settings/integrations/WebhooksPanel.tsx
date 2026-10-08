import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWebhooks, type CreateEndpointInput } from './useWebhooks';
import WebhookCreateModal from './WebhookCreateModal';
import WebhookDeliveriesTable from './WebhookDeliveriesTable';
import SecretRevealModal from './SecretRevealModal';

export function WebhooksPanel() {
  const { t } = useLanguage();
  const {
    endpoints, deliveries, maxEndpoints, enabled, planPaid, loading, forbidden,
    createEndpoint, toggleEndpoint, deleteEndpoint, testEndpoint, resendDelivery, resendFailed,
  } = useWebhooks();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  if (forbidden) return null;

  if (!enabled) {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('웹훅 연동')}</h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('웹훅 연동 기능이 현재 준비 중입니다.')}</p>
      </div>
    );
  }

  if (!planPaid) {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('웹훅 연동')}</h3>
        <p className="text-xs text-amber-600 dark:text-amber-400">{t('웹훅 연동은 유료 플랜에서만 지원됩니다.')}</p>
      </div>
    );
  }

  const activeEndpointsCount = endpoints.filter((e) => e.status === 'ACTIVE').length;
  const isLimitReached = activeEndpointsCount >= maxEndpoints;

  const handleCreate = async (input: CreateEndpointInput) => {
    const res = await createEndpoint(input);
    if (res?.secret) setCreatedSecret(res.secret);
  };

  const handleToggle = async (id: string, currentStatus: 'ACTIVE' | 'DISABLED') => {
    await toggleEndpoint(id, currentStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE');
  };

  const handleDelete = async (id: string) => {
    if (window.confirm(t('정말 이 웹훅 엔드포인트를 삭제하시겠습니까?'))) {
      await deleteEndpoint(id);
    }
  };

  const handleTest = async (id: string) => {
    setActionFeedback(t('테스트 전송 중...'));
    const res = await testEndpoint(id);
    setActionFeedback(res.ok ? t('테스트 전송이 완료되었습니다.') : t('테스트 전송에 실패했습니다.'));
    setTimeout(() => setActionFeedback(null), 3000);
  };

  const handleResendFailed = async (id: string) => {
    setActionFeedback(t('실패 건 재전송 요청 중...'));
    const res = await resendFailed(id);
    setActionFeedback(res.ok ? t('재전송 요청이 완료되었습니다.') : t('재전송 요청에 실패했습니다.'));
    setTimeout(() => setActionFeedback(null), 3000);
  };

  return (
    <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('웹훅 연동')}</h3>
            <span className="text-[11px] font-mono text-zinc-400">({activeEndpointsCount}/{maxEndpoints})</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {t('실시간 비즈니스 이벤트를 외부 수신처로 전송합니다.')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isLimitReached}
            onClick={() => setIsCreateOpen(true)}
            className="px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {t('새 웹훅 등록')}
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-xs text-indigo-700 dark:text-indigo-300">
          {actionFeedback}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {t('웹훅 목록을 불러오는 중...')}
        </div>
      ) : endpoints.length === 0 ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-700 rounded-lg">
          {t('등록된 웹훅 엔드포인트가 없습니다.')}
        </div>
      ) : (
        <div className="space-y-3">
          {endpoints.map((ep) => (
            <div
              key={ep.id}
              className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100 break-all">{ep.url_display}</span>
                  {ep.status === 'ACTIVE' ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">{t('정상')}</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">{t('비활성화')}</span>
                  )}
                  {ep.failing && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300">{t('전송 실패 감지')}</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {ep.events.map((ev) => (
                    <span key={ev} className="px-1.5 py-0.5 rounded text-[10px] bg-zinc-100 dark:bg-zinc-800 font-mono">
                      {ev === 'sales_order.confirmed' ? t('주문 확정') : ev === 'shipment.created' ? t('출고 생성') : ev === 'inventory.adjusted' ? t('재고 조정') : ev === 'approval.completed' ? t('결재 완료') : ev === 'tax_invoice.registered' ? t('세금계산서 등록') : ev}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button type="button" onClick={() => handleToggle(ep.id, ep.status)} className="px-2.5 py-1.5 text-xs rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition">
                  {ep.status === 'ACTIVE' ? t('끄기') : t('켜기')}
                </button>
                <button type="button" onClick={() => handleTest(ep.id)} className="px-2.5 py-1.5 text-xs rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition">
                  {t('테스트 전송')}
                </button>
                <button type="button" onClick={() => handleResendFailed(ep.id)} className="px-2.5 py-1.5 text-xs rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition">
                  {t('실패 일괄 재전송')}
                </button>
                <button type="button" onClick={() => handleDelete(ep.id)} className="px-2.5 py-1.5 text-xs rounded text-red-600 hover:text-red-700 dark:text-red-400 transition">
                  {t('삭제')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2 pt-2">
        <h4 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{t('최근 전송 이력')}</h4>
        <WebhookDeliveriesTable deliveries={deliveries} onResend={resendDelivery} />
      </div>

      <WebhookCreateModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} onCreate={handleCreate} />
      <SecretRevealModal isOpen={Boolean(createdSecret)} secret={createdSecret} title={t('웹훅 서명 비밀키 발급 완료')} onClose={() => setCreatedSecret(null)} />
    </div>
  );
}

export default WebhooksPanel;
