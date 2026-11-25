'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bot, Cpu, Download, FolderInput, Loader2, Power, ShieldCheck, Send } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/apiClient';
import type { LocalAiStatus } from '@/server/local/localAiRuntime';

export default function LocalAiSettingsCard() {
  const [status, setStatus] = useState<LocalAiStatus | null>(null);
  const [selectedModel, setSelectedModel] = useState('');
  const [importPath, setImportPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('');

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v2/local-ai');
      if (!res.ok) return;
      const data = (await res.json()) as LocalAiStatus;
      setStatus(data);
      if (data.activeModel) setSelectedModel(data.activeModel);
    } catch {
      // ignore poll error
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (status?.installProgress.state !== 'downloading') return;
    const t = setInterval(() => void loadStatus(), 1500);
    return () => clearInterval(t);
  }, [status?.installProgress.state, loadStatus]);

  async function runAction(payload: Record<string, unknown>, okMsg?: string) {
    setBusy(true);
    try {
      const res = await apiFetch('/api/v2/local-ai', { method: 'POST', body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data?.error?.message || '로컬 AI 요청 실패');
        return null;
      }
      if (okMsg) toast.success(okMsg);
      await loadStatus();
      return data;
    } finally {
      setBusy(false);
    }
  }

  const running = Boolean(status?.running);
  const downloading = status?.installProgress.state === 'downloading';

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${running ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'}`}>
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">오프라인 로컬 AI 엔진</h2>
            <p className="text-xs text-neutral-500 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              127.0.0.1 내부 전용 · 회사 데이터 외부 전송 차단 · AI 토큰 무제한(비용 0원)
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy || (!running && !(status?.models.length))}
          onClick={() => void runAction(running ? { action: 'stop' } : { action: 'start', model: selectedModel || undefined }, running ? '로컬 AI를 종료하고 메모리를 해제했습니다.' : '로컬 AI를 켰습니다.')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition disabled:opacity-50 cursor-pointer ${running ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-blue-600 hover:bg-blue-700 text-white'}`}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
          <span>{running ? '로컬 AI 끄기 (RAM 해제)' : '로컬 AI 켜기'}</span>
        </button>
      </div>

      <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
            <Cpu className="w-4 h-4" />설치된 경량 모델 (2~4GB GGUF)
          </span>
          <span className="text-neutral-500">{status?.binaryAvailable ? '엔진 준비됨 (llama-server)' : '엔진 미설치'}</span>
        </div>
        {status?.models.length ? (
          <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-xs">
            {status.models.map((m) => (
              <option key={m.name} value={m.name}>{m.name} ({m.sizeMb} MB)</option>
            ))}
          </select>
        ) : (
          <p className="text-amber-600 dark:text-amber-400">설치된 모델이 없습니다. 아래에서 기본 모델(약 2.0GB)을 내려받거나 PC의 `.gguf` 파일을 등록해 주세요.</p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            disabled={busy || downloading}
            onClick={() => void runAction({ action: 'install_default_model' }, 'Qwen2.5-3B 오프라인 모델 다운로드를 시작했습니다.')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading ? `다운로드 중 (${status?.installProgress.percent ?? 0}%)` : '기본 경량 모델 설치 (Qwen2.5-3B ~2.0GB)'}</span>
          </button>
        </div>

        <div className="flex gap-2 pt-1">
          <input
            type="text"
            value={importPath}
            onChange={(e) => setImportPath(e.target.value)}
            placeholder="오프라인 PC의 .gguf 모델 전체 경로 (예: D:\models\qwen2.5-3b-instruct-q4_k_m.gguf)"
            className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={busy || !importPath.trim()}
            onClick={() => void runAction({ action: 'import_model_path', path: importPath.trim() }, '로컬 모델 파일을 등록했습니다.')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold disabled:opacity-50 cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5" /><span>등록</span>
          </button>
        </div>
      </div>

      {running && (
        <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <div className="flex gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="로컬 AI에게 ERP 업무 질문을 입력해 보세요..."
              className="flex-1 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={busy || !prompt.trim()}
              onClick={async () => {
                const res = await runAction({ action: 'chat', prompt: prompt.trim() });
                if (res?.reply) setReply(res.reply);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" /><span>실행</span>
            </button>
          </div>
          {reply && <p className="p-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-sm whitespace-pre-wrap">{reply}</p>}
        </div>
      )}
    </div>
  );
}
