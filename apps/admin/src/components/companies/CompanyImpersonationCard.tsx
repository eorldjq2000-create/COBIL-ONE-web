"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Eye, Key, ShieldCheck, StopCircle, RefreshCw, AlertCircle, ExternalLink, Check } from "lucide-react";

interface CompanyImpersonationCardProps {
  company_code: string;
}

export default function CompanyImpersonationCard({ company_code }: CompanyImpersonationCardProps) {
  const [code, setCode] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [customToken, setCustomToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const fetchSessions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/admin/impersonation/sessions?company_code=${encodeURIComponent(company_code)}`);
      if (res.ok) {
        const data = await res.json();
        const list = data.sessions || [];
        setSessions(list);
        const active = list.find((s: any) => s.status === 'ACTIVE' && new Date(s.expires_at).getTime() > Date.now());
        setActiveSession(active || null);
      }
    } finally {
      setLoading(false);
    }
  }, [company_code]);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/impersonation/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_code, code: code.trim(), mfa_code: mfaCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "대신 보기 세션 시작에 실패했습니다.");
        return;
      }
      setCustomToken(data.custom_token || null);
      setActiveSession(data.session || null);
      setCode("");
      setMfaCode("");
      await fetchSessions();
    } catch {
      setError("서버 통신 중 오류가 발생했습니다.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnd = async (sid: string) => {
    setSubmitting(true);
    try {
      await fetch("/api/admin/impersonation/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid }),
      });
      setActiveSession(null);
      setCustomToken(null);
      await fetchSessions();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Eye className="w-5 h-5 text-indigo-400" />
          <span>고객 대신 보기 (읽기 전용 세션)</span>
        </div>
        <button onClick={fetchSessions} disabled={loading} className="text-slate-400 hover:text-white p-1">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {error && (
        <div className="bg-red-950/40 border border-red-800/60 rounded-lg p-3 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {activeSession ? (
        <div className="bg-amber-950/30 border border-amber-600/50 rounded-lg p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">세션 활성화됨 (진행 중)</span>
            <button onClick={() => handleEnd(activeSession.sid)} disabled={submitting} className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-xs flex items-center gap-1 transition-colors">
              <StopCircle className="w-3.5 h-3.5" />
              <span>세션 종료</span>
            </button>
          </div>
          <div className="text-xs text-slate-300 space-y-1">
            <div><span className="text-slate-500">세션 ID:</span> {activeSession.sid}</div>
            <div><span className="text-slate-500">만료 예정:</span> {new Date(activeSession.expires_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</div>
          </div>
          {customToken && (
            <div className="pt-2 border-t border-amber-800/40">
              <button
                onClick={() => { navigator.clipboard.writeText(customToken); setCopiedToken(true); setTimeout(() => setCopiedToken(false), 2000); }}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded flex items-center gap-1"
              >
                {copiedToken ? <Check className="w-3.5 h-3.5 text-green-400" /> : <ExternalLink className="w-3.5 h-3.5" />}
                <span>{copiedToken ? "토큰 복사됨" : "커스텀 토큰 복사"}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleStart} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">고객 동의 6자리 코드</label>
              <div className="relative">
                <Key className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="예: 123456" maxLength={6} required
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">관리자 MFA 인증코드 (TOTP 6자리)</label>
              <div className="relative">
                <ShieldCheck className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="000000" maxLength={6}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>
          <button type="submit" disabled={submitting || code.length !== 6} className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors">
            {submitting ? "세션 연결 중..." : "대신 보기 세션 시작 (읽기 전용)"}
          </button>
        </form>
      )}

      {sessions.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="text-xs font-medium text-slate-400">최근 대신 보기 이력</div>
          <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/60 text-xs">
            {sessions.map((s) => (
              <div key={s.sid} className="py-2 flex items-center justify-between">
                <div>
                  <div className="text-slate-300 font-mono text-[11px]">{s.sid.slice(0, 12)}...</div>
                  <div className="text-slate-500 text-[10px]">{new Date(s.started_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</div>
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                  s.status === 'ACTIVE' ? 'bg-amber-900/50 text-amber-300' : 'bg-slate-800 text-slate-400'
                }`}>
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
