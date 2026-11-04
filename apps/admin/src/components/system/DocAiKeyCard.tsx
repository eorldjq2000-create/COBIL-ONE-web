'use client';

import React, { useState } from 'react';
import { useDocAiKey } from '@/hooks/useDocAiKey';
import { canSubmitKey, enableConfirmText } from './docAiKeyForm.logic';
import { Bot, Lock, AlertTriangle } from 'lucide-react';

export default function DocAiKeyCard() {
  const {
    isSuperAdmin,
    loading,
    busy,
    hasKey,
    hasPrev,
    docAiReady,
    submitKey,
    discardPrev,
    setDocAiReady,
  } = useDocAiKey();

  const [inputKey, setInputKey] = useState('');
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [showEnableConfirm, setShowEnableConfirm] = useState(false);

  const isSubmitAllowed = canSubmitKey({ isSuperAdmin, input: inputKey, busy });

  const handleKeySubmit = async () => {
    if (!isSubmitAllowed) return;
    const ok = await submitKey(inputKey);
    if (ok) setInputKey('');
  };

  const handleDiscard = async () => {
    const ok = await discardPrev();
    if (ok) setShowDiscardConfirm(false);
  };

  const handleSwitchClick = async () => {
    if (!isSuperAdmin || busy || loading) return;
    if (docAiReady) {
      setShowEnableConfirm(false);
      await setDocAiReady(false);
    } else {
      setShowEnableConfirm(true);
    }
  };

  const handleConfirmEnable = async () => {
    const ok = await setDocAiReady(true);
    if (ok) setShowEnableConfirm(false);
  };

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 bg-white dark:bg-neutral-900 shadow-sm space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-100">사내 문서 AI</h2>
            <p className="text-xs text-neutral-500">사내 문서 AI 전용 Gemini 키와 출시 활성화 상태를 관리합니다.</p>
          </div>
        </div>

        {!isSuperAdmin && (
          <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400 font-medium px-2.5 py-1 bg-amber-50 dark:bg-amber-950/30 rounded-lg">
            <Lock className="w-3.5 h-3.5" />
            최고관리자만 바꿀 수 있습니다
          </div>
        )}
      </div>

      {/* 구역 1: 전용 Gemini 키 */}
      <div className="space-y-3 pt-1 border-t border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">전용 Gemini 키</span>
          <div className="flex items-center gap-2 text-xs">
            <span className={`px-2 py-0.5 rounded-md font-medium ${hasKey ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'}`}>
              키 {hasKey ? '설정됨' : '없음'}
            </span>
            <span className={`px-2 py-0.5 rounded-md font-medium ${hasPrev ? 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400' : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'}`}>
              이전 키 {hasPrev ? '보관 중' : '없음'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="password"
            autoComplete="off"
            value={inputKey}
            onChange={(e) => setInputKey(e.target.value)}
            disabled={!isSuperAdmin || busy || loading}
            placeholder={hasKey ? '설정됨 — 바꾸려면 새 키 입력' : '없음'}
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={handleKeySubmit}
            disabled={!isSubmitAllowed}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? '저장 중…' : '바꾸기'}
          </button>
        </div>

        <p className="text-[11px] text-neutral-400">
          키를 바꾸면 옛 키는 이전 키 칸에 한 칸만 보관됩니다. 모든 회사가 다시 색인된 뒤 폐기하세요.
        </p>

        {hasPrev && (
          <div className="pt-1">
            {!showDiscardConfirm ? (
              <button
                type="button"
                onClick={() => setShowDiscardConfirm(true)}
                disabled={!isSuperAdmin || busy || loading}
                className="px-3 py-1.5 bg-neutral-100 hover:bg-red-50 text-neutral-700 hover:text-red-600 dark:bg-neutral-800 dark:hover:bg-red-950/30 dark:text-neutral-300 dark:hover:text-red-400 text-xs rounded-lg transition-colors disabled:opacity-40"
              >
                이전 키 폐기
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs bg-red-50 dark:bg-red-950/20 p-2.5 rounded-xl border border-red-100 dark:border-red-900/40">
                <span className="text-red-700 dark:text-red-300 flex-1">이전 키를 폐기합니다. 계속할까요?</span>
                <button
                  type="button"
                  onClick={handleDiscard}
                  disabled={busy}
                  className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50"
                >
                  폐기
                </button>
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  disabled={busy}
                  className="px-2.5 py-1 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors disabled:opacity-50"
                >
                  취소
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 구역 2: 출시 스위치 */}
      <div className="space-y-3 pt-3 border-t border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 block">출시 스위치</span>
            <span className="text-[11px] text-neutral-500">변호사 검토 + 50질의 평가 통과 후 켜기</span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={docAiReady}
            disabled={!isSuperAdmin || busy || loading}
            onClick={handleSwitchClick}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${docAiReady ? 'bg-blue-600' : 'bg-neutral-300 dark:bg-neutral-700'}`}
          >
            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${docAiReady ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        </div>

        {showEnableConfirm && !docAiReady && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl space-y-2 text-xs">
            <div className="flex items-start gap-1.5 text-amber-800 dark:text-amber-200 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{enableConfirmText()}</span>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowEnableConfirm(false)}
                disabled={busy}
                className="px-3 py-1 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-lg text-xs"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleConfirmEnable}
                disabled={busy}
                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-xs"
              >
                정말 켜기
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
export { DocAiKeyCard };
