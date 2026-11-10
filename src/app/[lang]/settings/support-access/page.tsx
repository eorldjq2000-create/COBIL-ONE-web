"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { ShieldCheck, Clock, Key, AlertTriangle, Copy, Check, StopCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { v2Fetch } from "@/lib/v2/client";

export default function SupportAccessPage() {
  const { t } = useLanguage();
  const { appUser, me } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [maxMinutes, setMaxMinutes] = useState(30);
  const [activeGrant, setActiveGrant] = useState<any>(null);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const issueIdempKey = useRef<string>(crypto.randomUUID());
  const revokeIdempKey = useRef<string>(crypto.randomUUID());
  const termIdempKey = useRef<string>(crypto.randomUUID());

  const companyId = appUser?.company_code ?? me?.currentCompanyId ?? undefined;
  const targetMembershipId =
    me?.memberships?.find((m) => m.companyId === companyId)?.membershipId ??
    me?.memberships?.[0]?.membershipId ?? (appUser as any)?.membership_id ?? (appUser as any)?.membershipId;

  const fetchStatus = useCallback(async () => {
    try {
      setLoading(true);
      try {
        const data = await v2Fetch<any>("/api/v2/r/support-access", { companyId });
        if (data?.rows) setActiveGrant(data.rows.find((r: any) => r.status === "ACTIVE") || null);
        else if (data?.active_grant !== undefined) setActiveGrant(data.active_grant);
      } catch {
        setActionError(t("지원 접속 상태를 불러오지 못했습니다."));
      }
      try {
        const sess = await v2Fetch<any>("/api/v2/impersonation/sessions", { companyId });
        setActiveSession(sess?.rows?.find((s: any) => s.status === "ACTIVE") ?? null);
      } catch {
        setActiveSession(null);
      }
    } finally { setLoading(false); }
  }, [companyId, t]);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const handleIssue = async () => {
    if (!targetMembershipId) return;
    setSubmitting(true);
    setActionError(null);
    try {
      const ttl = Math.min(60, Math.max(5, maxMinutes));
      const res = await v2Fetch<any>("/api/v2/impersonation/approvals", {
        method: "POST", companyId, headers: { "Idempotency-Key": issueIdempKey.current },
        body: JSON.stringify({ target_membership_id: targetMembershipId, ttl_minutes: ttl }),
      });
      setIssuedCode(res.code || res.grant?.code || null);
      issueIdempKey.current = crypto.randomUUID();
      await fetchStatus();
    } catch (e: any) {
      setActionError(e?.message || t("열람 코드 발급에 실패했습니다."));
    } finally { setSubmitting(false); }
  };

  const handleRevoke = async () => {
    if (!activeGrant?.id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await v2Fetch<any>(`/api/v2/r/support-access/${activeGrant.id}/cancel`, {
        method: "POST", companyId, headers: { "Idempotency-Key": revokeIdempKey.current },
        body: JSON.stringify({ reason: "사용자 요청 취소" }),
      });
      revokeIdempKey.current = crypto.randomUUID();
      setIssuedCode(null);
      await fetchStatus();
    } catch (e: any) {
      setActionError(e?.message || t("코드 취소에 실패했습니다."));
    } finally { setSubmitting(false); }
  };

  const handleTerminateSession = async () => {
    const sid = activeSession?.id || activeSession?.sid;
    if (!sid) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await v2Fetch<any>(`/api/v2/impersonation/sessions/${sid}/end`, {
        method: "POST", companyId, headers: { "Idempotency-Key": termIdempKey.current },
      });
      termIdempKey.current = crypto.randomUUID();
      setActiveSession(null);
      await fetchStatus();
    } catch (e: any) {
      setActionError(e?.message || t("세션 종료에 실패했습니다."));
    } finally { setSubmitting(false); }
  };

  const copyCode = () => {
    if (!issuedCode) return;
    navigator.clipboard.writeText(issuedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      <div className="border-b border-neutral-700 pb-4">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-blue-400" />
          <span>{t("지원팀 화면 열람 허용")}</span>
        </h1>
        <p className="text-sm text-neutral-400 mt-1">{t("기술 지원이 필요한 경우 지원팀에 제한된 시간 동안 읽기 전용 화면 열람 권한을 부여합니다.")}</p>
      </div>
      {actionError && <div className="p-3 bg-red-900/40 border border-red-700 rounded-lg text-xs text-red-300">{actionError}</div>}
      {activeSession && (
        <div className="bg-amber-950/40 border border-amber-600/50 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 animate-pulse" />
              <span>{t("지원팀 열람 세션 진행 중")}</span>
            </span>
            <button onClick={handleTerminateSession} disabled={submitting} className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50">
              <StopCircle className="w-3.5 h-3.5" />
              <span>{t("즉시 접속 강제 종료")}</span>
            </button>
          </div>
          <p className="text-xs text-neutral-300">{t("코빌 기술지원 담당자가 현재 화면을 열람 중입니다. 작업이 완료되면 즉시 종료할 수 있습니다.")}</p>
        </div>
      )}
      <div className="bg-neutral-800/60 border border-neutral-700 rounded-xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Key className="w-5 h-5 text-neutral-400" />
          <span>{t("열람 코드 발급")}</span>
        </h2>
        {issuedCode && (
          <div className="bg-blue-950/30 border border-blue-600/40 rounded-lg p-4 space-y-2">
            <div className="text-xs text-blue-300 font-medium">{t("발급된 6자리 열람 코드 (1회만 표시)")}</div>
            <div className="flex items-center gap-3">
              <span className="text-3xl font-mono font-bold tracking-widest text-white">{issuedCode}</span>
              <button onClick={copyCode} className="px-3 py-1.5 bg-neutral-700 hover:bg-neutral-600 text-neutral-200 rounded text-xs flex items-center gap-1 transition-colors">
                {copied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t("복사됨") : t("복사")}</span>
              </button>
            </div>
            <p className="text-xs text-neutral-400">{t("지원 담당자에게 이 코드를 전달해주세요. 코드는 발급 후 24시간 동안 유효합니다.")}</p>
          </div>
        )}
        {activeGrant && !issuedCode && (
          <div className="flex items-center justify-between bg-neutral-900/60 border border-neutral-700/80 rounded-lg p-4">
            <div className="space-y-1">
              <div className="text-sm font-medium text-white">{t("유효한 열람 코드가 대기 중입니다")}</div>
              <div className="text-xs text-neutral-400 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5" />
                <span>{t("최대 열람 시간:")} {activeGrant.max_minutes || 30}{t("분")}</span>
              </div>
            </div>
            <button onClick={handleRevoke} disabled={submitting} className="px-3 py-1.5 bg-neutral-700 hover:bg-neutral-600 text-white rounded text-xs font-medium transition-colors disabled:opacity-50">
              <span>{t("코드 취소")}</span>
            </button>
          </div>
        )}
        {!activeGrant && !issuedCode && (
          <div className="space-y-4">
            {!targetMembershipId && (
              <div className="p-3 bg-amber-950/40 border border-amber-700/60 rounded-lg text-xs text-amber-300">
                {t("이 회사의 구성원 정보를 찾지 못해 열람 코드를 발급할 수 없습니다.")}
              </div>
            )}
            <div className="space-y-2">
              <label className="text-xs font-medium text-neutral-300 block">{t("세션 유지 시간")}</label>
              <div className="flex gap-2">
                {[15, 30, 60].map((mins) => (
                  <button key={mins} type="button" onClick={() => setMaxMinutes(mins)} className={`px-4 py-2 rounded-lg text-xs font-medium border transition-colors ${maxMinutes === mins ? "bg-blue-600 border-blue-500 text-white" : "bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-800"}`}>
                    <span>{mins}{t("분")}</span>
                  </button>
                ))}
              </div>
            </div>
            <button onClick={handleIssue} disabled={submitting || loading || !targetMembershipId} className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50">
              <span>{submitting ? t("발급 중...") : t("열람 코드 발급")}</span>
            </button>
          </div>
        )}
      </div>
      <div className="bg-neutral-800/30 border border-neutral-700/60 rounded-xl p-5 space-y-2 text-xs text-neutral-400">
        <div className="font-semibold text-neutral-300">{t("보안 및 개인정보 보호 안내")}</div>
        <ul className="list-disc list-inside space-y-1">
          <li>{t("지원팀은 오직 읽기 전용으로만 접근 가능하며, 어떤 데이터도 수정/삭제할 수 없습니다.")}</li>
          <li>{t("급여 내역, 결제 정보 등 민감한 개인정보는 지원팀에게 노출되지 않고 자동 차단됩니다.")}</li>
          <li>{t("열람 중 발생한 모든 접근 기록은 세션 감사 로그에 영구 저장됩니다.")}</li>
        </ul>
      </div>
    </div>
  );
}
