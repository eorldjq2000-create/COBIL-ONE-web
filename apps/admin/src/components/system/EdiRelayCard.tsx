'use client';

import React from 'react';
import { useEdiRelaySettings } from '@/hooks/useEdiRelaySettings';
import {
  urlProblemText,
  enableBlockedReason,
} from './ediRelayForm.logic';
import { Server, Save, Lock } from 'lucide-react';

export function EdiRelayCard() {
  const {
    server,
    form,
    setForm,
    isSuperAdmin,
    loading,
    saving,
    canSave,
    save,
  } = useEdiRelaySettings();

  const problemText = urlProblemText(form.urlInput);
  const blockedReason = enableBlockedReason(form, server);

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-white dark:bg-neutral-900 shadow-sm space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-xl">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
              EDI 전송 서버(릴레이)
            </h2>
            <p className="text-xs text-neutral-500">
              고객사 EDI 메시지 중계 전송을 위한 릴레이 서버 설정을 관리합니다.
            </p>
          </div>
        </div>

        {!isSuperAdmin && (
          <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium px-2.5 py-1 bg-amber-50 dark:bg-amber-950/30 rounded-lg">
            <Lock className="w-3.5 h-3.5" />
            최고 관리자만 바꿀 수 있습니다
          </div>
        )}
      </div>

      <div className="space-y-4 pt-1">
        {/* Enable Checkbox */}
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="edi_relay_enabled"
            checked={form.enabled}
            disabled={!isSuperAdmin || saving || loading}
            onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="w-4 h-4 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 disabled:opacity-50"
          />
          <label htmlFor="edi_relay_enabled" className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 select-none">
            사용
          </label>
        </div>

        {/* URL Input */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="edi_relay_url" className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              릴레이 서버 주소
            </label>
            {server.hasUrl && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 rounded">
                설정됨
              </span>
            )}
          </div>
          <input
            type="text"
            id="edi_relay_url"
            value={form.urlInput}
            disabled={!isSuperAdmin || saving || loading}
            onChange={(e) => setForm((prev) => ({ ...prev, urlInput: e.target.value }))}
            placeholder={server.hasUrl ? '변경할 경우 새 https:// 주소 입력' : 'https://relay.example.com'}
            className="w-full text-xs p-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 disabled:opacity-50 font-mono"
          />
          {problemText && (
            <p className="text-xs text-red-500 font-medium">{problemText}</p>
          )}
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            고객 서버의 허용 목록(EDI_RELAY_ALLOWED_HOSTS)에 없는 주소는 저장은 되지만 전송이 막힙니다
          </p>
        </div>

        {/* HMAC Secret Input */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="edi_relay_hmac_secret" className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              서명 비밀값 (HMAC Secret)
            </label>
            {server.hasSecret ? (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 rounded">
                설정됨
              </span>
            ) : (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 rounded">
                없음
              </span>
            )}
          </div>
          <input
            type="password"
            id="edi_relay_hmac_secret"
            value={form.secretInput}
            disabled={!isSuperAdmin || saving || loading}
            onChange={(e) => setForm((prev) => ({ ...prev, secretInput: e.target.value }))}
            placeholder={server.hasSecret ? '설정됨 (비워 두면 기존 비밀 유지)' : '없음 (1~512자 입력)'}
            className="w-full text-xs p-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 disabled:opacity-50 font-mono"
          />
        </div>

        {/* Blocked Reason */}
        {blockedReason && (
          <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
            {blockedReason}
          </p>
        )}

        {/* Save Button */}
        <div className="pt-2 flex justify-end">
          <button
            type="button"
            disabled={!canSave}
            onClick={() => save()}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors"
          >
            <Save className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
