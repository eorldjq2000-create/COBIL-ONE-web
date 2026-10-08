import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiKeys, type CreateApiKeyInput } from './useApiKeys';
import ApiKeyCreateModal from './ApiKeyCreateModal';
import SecretRevealModal from './SecretRevealModal';

export function ApiKeysPanel() {
  const { t } = useLanguage();
  const { keys, limits, enabled, planPaid, loading, forbidden, createKey, revokeKey } = useApiKeys();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);

  if (forbidden) return null;

  if (!enabled) {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('공개 API 키')}</h3>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{t('공개 API 기능이 현재 준비 중입니다.')}</p>
      </div>
    );
  }

  if (!planPaid) {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-2">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('공개 API 키')}</h3>
        <p className="text-xs text-amber-600 dark:text-amber-400">{t('공개 API 키 발급은 유료 플랜에서만 지원됩니다.')}</p>
      </div>
    );
  }

  const activeKeysCount = keys.filter((k) => !k.revoked).length;
  const maxKeys = limits?.public_api_max_keys ?? 5;
  const isLimitReached = activeKeysCount >= maxKeys;

  const handleCreate = async (input: CreateApiKeyInput) => {
    const res = await createKey(input);
    if (res?.token) {
      setCreatedSecret(res.token);
    }
  };

  const handleRevoke = async (id: string) => {
    if (window.confirm(t('정말 이 API 키를 폐기하시겠습니까? 폐기 후 복구할 수 없습니다.'))) {
      await revokeKey(id);
    }
  };

  return (
    <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('공개 API 키')}</h3>
            <span className="text-[11px] font-mono text-zinc-400">({activeKeysCount}/{maxKeys})</span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {t('외부 시스템 및 연동 프로그램을 위한 API 키를 발급하고 관리합니다.')}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/openapi/v1.json"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition"
          >
            {t('개발자 문서')}
          </a>
          <button
            type="button"
            disabled={isLimitReached}
            onClick={() => setIsCreateOpen(true)}
            className="px-3.5 py-2 min-h-[40px] text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {t('새 API 키 발급')}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {t('API 키 목록을 불러오는 중...')}
        </div>
      ) : keys.length === 0 ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-700 rounded-lg">
          {t('발급된 API 키가 없습니다.')}
        </div>
      ) : (
        <div className="overflow-x-auto border border-zinc-200 dark:border-zinc-700 rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 dark:bg-zinc-900/50 text-zinc-600 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-700">
              <tr>
                <th className="px-3 py-2.5 font-medium">{t('키 이름')}</th>
                <th className="px-3 py-2.5 font-medium">{t('공개 API 키')}</th>
                <th className="px-3 py-2.5 font-medium">{t('권한 범위')}</th>
                <th className="px-3 py-2.5 font-medium">{t('오늘 사용량')}</th>
                <th className="px-3 py-2.5 font-medium">{t('만료 기간')}</th>
                <th className="px-3 py-2.5 font-medium">{t('상태')}</th>
                <th className="px-3 py-2.5 font-medium text-right">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700/60 text-zinc-800 dark:text-zinc-200">
              {keys.map((k) => (
                <tr key={k.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-750/30">
                  <td className="px-3 py-2.5 font-medium">{k.name}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-500">
                    {k.prefix}••••••••{k.last4}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {k.scopes.map((s) => (
                        <span key={s} className="px-1.5 py-0.5 rounded text-[10px] bg-zinc-100 dark:bg-zinc-800 font-mono">
                          {s}
                          {s === 'read:clients' && (
                            <span className="ml-1 text-red-500 font-sans">({t('개인정보 포함')})</span>
                          )}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-zinc-500">
                    {t('요청')} {k.requests_today} / {t('읽기')} {k.reads_today}
                  </td>
                  <td className="px-3 py-2.5 text-zinc-500">
                    {k.expires_at ? k.expires_at.slice(0, 10) : '-'}
                  </td>
                  <td className="px-3 py-2.5">
                    {k.revoked ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                        {t('폐기됨')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                        {t('정상')}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {!k.revoked && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(k.id)}
                        className="text-xs text-red-600 hover:text-red-700 dark:text-red-400 transition"
                      >
                        {t('폐기')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ApiKeyCreateModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreate={handleCreate}
      />

      <SecretRevealModal
        isOpen={Boolean(createdSecret)}
        secret={createdSecret}
        onClose={() => setCreatedSecret(null)}
      />
    </div>
  );
}

export default ApiKeysPanel;
