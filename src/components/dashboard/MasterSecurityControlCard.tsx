"use client";

import React, { useState, useEffect } from "react";
import { ShieldCheck, Lock, Users, Activity, ToggleLeft, ToggleRight, Sparkles } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { doc, collection, query, where, onSnapshot } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";

interface MasterSecurityControlCardProps {
  userRole?: string;
  appUser?: any;
}

export interface RbacPermissions {
  canViewFinance: boolean;
  canViewPayroll: boolean;
  canManageWarehouse: boolean;
  canApproveOrders: boolean;
}

export default function MasterSecurityControlCard({ userRole = "staff", appUser }: MasterSecurityControlCardProps) {
  const { t, formatCurrency } = useLanguage();

  // Master 권한 가드
  const isMaster = userRole === "master" || appUser?.role === "master";

  const [planName, setPlanName] = useState("ENTERPRISE PRO");
  const [tokenBalance, setTokenBalance] = useState<number>(10000);
  const [pendingApprovalCnt, setPendingApprovalCnt] = useState(0);

  const [permissions, setPermissions] = useState<RbacPermissions>({
    canViewFinance: true,
    canViewPayroll: true,
    canManageWarehouse: true,
    canApproveOrders: true,
  });

  // Firestore 실시간 실데이터 구독
  useEffect(() => {
    if (!appUser?.company_code) {
      if ((appUser as any)?.ai_token_balance !== undefined) {
        setTokenBalance(Number((appUser as any).ai_token_balance));
      }
      return;
    }
    const compCode = appUser.company_code;

    // 1. 회사 정보 (요금제, AI 잔여 토큰량, RBAC 설정) 실시간 구독
    const compRef = doc(db, "Companies", compCode);
    const unsubComp = onSnapshot(compRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.subscription_plan || data.plan || data.subscription_tier) {
          setPlanName(data.subscription_plan || data.plan || data.subscription_tier);
        }
        const bal = data.ai_token_balance ?? data.ai_tokens ?? (appUser as any)?.ai_token_balance ?? 10000;
        setTokenBalance(Number(bal));

        if (data.rbac_permissions) {
          setPermissions(prev => ({ ...prev, ...data.rbac_permissions }));
        }
      }
    }, err => console.error("Company master security sync error:", err));

    // 2. 결재 대기 문서 실시간 수량 구독
    const approvalQ = query(
      collection(db, "Companies", compCode, "ApprovalDocs"),
      where("status", "==", "PENDING")
    );
    const unsubApproval = onSnapshot(approvalQ, (snap) => {
      setPendingApprovalCnt(snap.docs.length);
    }, err => console.error("ApprovalDocs sync error:", err));

    return () => {
      unsubComp();
      unsubApproval();
    };
  }, [appUser]);

  if (!isMaster) return null;

  const togglePerm = async (key: keyof RbacPermissions) => {
    if (!appUser?.company_code) {
      setPermissions(prev => ({ ...prev, [key]: !prev[key] }));
      return;
    }

    const nextValue = !permissions[key];
    const updatedPerms = { ...permissions, [key]: nextValue };
    setPermissions(updatedPerms);

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/settings/rbac", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ rbac_permissions: updatedPerms })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(t(`${key} ${nextValue ? "권한 허용" : "권한 차단"} 설정이 반영되었습니다.`));
    } catch (err) {
      console.error("Failed to update RBAC permissions:", err);
      toast.error(t('보안 권한 변경 중 오류가 발생했습니다.'));
    }
  };

  return (
    <section className="p-5 rounded-2xl bg-gradient-to-br from-neutral-900 via-neutral-900 to-neutral-950 text-white border border-neutral-800 shadow-xl space-y-4 animate-in fade-in duration-300">
      {/* 헤더 바 */}
      <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black text-base">{t('사장님(Master) 전용 대표 보안 & RBAC 통제 센터')}</span>
              <span className="px-2 py-0.5 bg-amber-400/20 text-amber-300 text-[10px] font-black rounded-full border border-amber-400/30">
                MASTER ONLY
              </span>
            </div>
            <p className="text-xs text-neutral-400">{t('전사 AI 토큰 잔여량, 직원 권한(RBAC) 통제 및 무결성 보안 감사 타임라인')}</p>
          </div>
        </div>
      </div>

      {/* 지표 Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="bg-neutral-800/50 p-3.5 rounded-xl border border-neutral-750">
          <span className="text-neutral-400 block mb-1">{t('사용 중인 요금제')}</span>
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-sm text-cyan-400 font-mono uppercase">{planName}</span>
            <span className="text-[10px] text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-md">{t('정상 구독')}</span>
          </div>
        </div>

        {/* 잔여 토큰만 깔끔하게 노출 (최대량 분모 표기 제거) */}
        <div className="bg-neutral-800/50 p-3.5 rounded-xl border border-neutral-750">
          <span className="text-neutral-400 block mb-1">{t('AI 토큰 잔여량')}</span>
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-sm text-purple-400 font-mono">
              {tokenBalance.toLocaleString()} Tokens
            </span>
            <Sparkles className="w-4 h-4 text-purple-400 animate-pulse" />
          </div>
        </div>

        <div className="bg-neutral-800/50 p-3.5 rounded-xl border border-neutral-750">
          <span className="text-neutral-400 block mb-1">{t('결재 대기 중 문서')}</span>
          <div className="flex items-center justify-between">
            <span className="font-extrabold text-sm text-amber-400 font-mono">{pendingApprovalCnt} {t('건')}</span>
            <span className="text-[10px] text-amber-300 bg-amber-950 px-2 py-0.5 rounded-md">
              {pendingApprovalCnt > 0 ? t('승인 대기중') : t('대기 없음')}
            </span>
          </div>
        </div>
      </div>

      {/* 전사 RBAC 권한 통제 스위치 */}
      <div className="pt-2 space-y-2">
        <span className="text-xs font-bold text-neutral-300 block">{t('🔒 전사 직원 세부 보안 권한 (RBAC) 1클릭 통제')}</span>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => togglePerm("canViewFinance")}
            className="p-2.5 bg-neutral-800/80 hover:bg-neutral-800 rounded-xl border border-neutral-700 flex items-center justify-between transition"
          >
            <span className="text-[11px] font-bold text-neutral-300">{t('회계 장부 조회')}</span>
            {permissions.canViewFinance ? <ToggleRight className="w-5 h-5 text-emerald-400" /> : <ToggleLeft className="w-5 h-5 text-neutral-500" />}
          </button>

          <button
            type="button"
            onClick={() => togglePerm("canViewPayroll")}
            className="p-2.5 bg-neutral-800/80 hover:bg-neutral-800 rounded-xl border border-neutral-700 flex items-center justify-between transition"
          >
            <span className="text-[11px] font-bold text-neutral-300">{t('직원 급여 명세')}</span>
            {permissions.canViewPayroll ? <ToggleRight className="w-5 h-5 text-emerald-400" /> : <ToggleLeft className="w-5 h-5 text-neutral-500" />}
          </button>

          <button
            type="button"
            onClick={() => togglePerm("canManageWarehouse")}
            className="p-2.5 bg-neutral-800/80 hover:bg-neutral-800 rounded-xl border border-neutral-700 flex items-center justify-between transition"
          >
            <span className="text-[11px] font-bold text-neutral-300">{t('창고 수불 관리')}</span>
            {permissions.canManageWarehouse ? <ToggleRight className="w-5 h-5 text-emerald-400" /> : <ToggleLeft className="w-5 h-5 text-neutral-500" />}
          </button>

          <button
            type="button"
            onClick={() => togglePerm("canApproveOrders")}
            className="p-2.5 bg-neutral-800/80 hover:bg-neutral-800 rounded-xl border border-neutral-700 flex items-center justify-between transition"
          >
            <span className="text-[11px] font-bold text-neutral-300">{t('전자 결재 승인')}</span>
            {permissions.canApproveOrders ? <ToggleRight className="w-5 h-5 text-emerald-400" /> : <ToggleLeft className="w-5 h-5 text-neutral-500" />}
          </button>
        </div>
      </div>
    </section>
  );
}
