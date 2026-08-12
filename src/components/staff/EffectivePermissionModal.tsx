"use client";

import React, { useState, useEffect } from "react";
import { X, Loader2, ShieldCheck } from "lucide-react";
import { useApiClient } from "@/lib/apiClient";
import { StaffUser } from "@/hooks/useStaffManagement";

interface EffectivePermissionModalProps {
  user: StaffUser | null;
  onClose: () => void;
}

const MODULE_LABELS: Record<string, string> = {
  canWriteFinance: "재무/회계",
  canWriteSales: "영업/수주",
  canWriteProduction: "생산/MES",
  canManageWarehouse: "창고/재고",
  canApproveOrders: "결재 승인",
};

const SOURCE_LABELS: Record<string, string> = {
  individual: "개인 설정",
  department_block: "부서 미허용으로 차단",
  rank_matrix: "직급 매트릭스",
  legacy_threshold: "레거시 기본값",
  master: "최고관리자",
  tenant_mismatch: "소속 불일치",
};

interface PermResult {
  moduleKey: string;
  allowed: boolean;
  source: string;
}

export function EffectivePermissionModal({ user, onClose }: EffectivePermissionModalProps) {
  const apiFetch = useApiClient();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<PermResult[]>([]);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError(null);

    apiFetch(`/api/hr/staff/effective-permissions?targetUid=${user.uid}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "실효 권한을 불러오지 못했습니다.");
        }
        return res.json();
      })
      .then((data) => {
        setPermissions(data.permissions || []);
      })
      .catch((err: any) => {
        console.error("[EffectivePermissionModal] error:", err);
        setError(err.message || "오류가 발생했습니다.");
      })
      .finally(() => setLoading(false));
  }, [user, apiFetch]);

  if (!user) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-gray-200 dark:border-neutral-800 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-500" />
            <div>
              <h3 className="font-bold text-base text-gray-900 dark:text-white">
                {user.user_name} 님 실효 권한 리포트
              </h3>
              <p className="text-xs text-gray-500">{user.email} ({user.rank || "사원"})</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[60vh] overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-neutral-400 gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
              <span className="text-sm">실효 권한 분석 중...</span>
            </div>
          ) : error ? (
            <div className="p-4 text-center text-xs text-red-500 bg-red-50 dark:bg-red-950/30 rounded-xl">
              {error}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-800">
                    <th className="text-left py-2.5 px-3 font-bold text-gray-500 dark:text-gray-400">쓰기 모듈</th>
                    <th className="text-center py-2.5 px-3 font-bold text-gray-500 dark:text-gray-400">허용 여부</th>
                    <th className="text-right py-2.5 px-3 font-bold text-gray-500 dark:text-gray-400">판정 근거</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {permissions.map((p) => (
                    <tr key={p.moduleKey} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                      <td className="py-2.5 px-3 font-semibold text-gray-800 dark:text-gray-200">
                        {MODULE_LABELS[p.moduleKey] || p.moduleKey}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            p.allowed
                              ? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                              : "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400"
                          }`}
                        >
                          {p.allowed ? "허용" : "차단"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-gray-600 dark:text-gray-400">
                        {SOURCE_LABELS[p.source] || p.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-neutral-800 flex justify-end bg-gray-50 dark:bg-neutral-900/50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold bg-gray-200 hover:bg-gray-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-800 dark:text-gray-200 rounded-xl transition-colors"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
