"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Loader2, ShieldCheck } from "lucide-react";
import { useApiClient } from "@/lib/apiClient";
import { v2Fetch } from "@/lib/v2/client";
import { useAuth } from "@/contexts/AuthContext";
import { StaffUser } from "@/hooks/useStaffManagement";
import { memberPermissionsPath } from "@/hooks/staff-management/memberPermissionsApi";

interface EffectivePermissionModalProps {
  user: StaffUser | null;
  onClose: () => void;
}

const MODULE_LABELS: Record<string, string> = {
  canWriteFinance: "재무/회계",
  canWriteSales: "영업/수주",
  canWritePurchase: "구매/발주",
  canWriteLogistics: "물류/출하",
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
  server_grant: "부여된 권한",
};

interface PermResult {
  moduleKey: string;
  allowed: boolean;
  source: string;
}

export function EffectivePermissionModal({ user, onClose }: EffectivePermissionModalProps) {
  const apiFetch = useApiClient();
  const { appUser, me } = useAuth();
  const companyId = (me?.currentCompanyId ?? appUser?.company_id) ?? undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<PermResult[]>([]);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError(null);

    if (user.member_id) {
      const controller = new AbortController();
      v2Fetch<{ permissions?: Record<string, unknown> }>(
        memberPermissionsPath(user.member_id),
        { companyId, signal: controller.signal },
      )
        .then((data) => {
          if (controller.signal.aborted) return;
          setPermissions(
            Object.keys(MODULE_LABELS).map((moduleKey) => ({
              moduleKey,
              allowed: data.permissions?.[moduleKey] === true,
              source: "server_grant",
            })),
          );
        })
        .catch((err: any) => {
          if (controller.signal.aborted) return;
          console.error("[EffectivePermissionModal] error:", err);
          setError(err?.message || "실효 권한을 불러오지 못했습니다.");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }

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
  }, [user, apiFetch, companyId]);

  if (!user) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-900/50">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h3 className="font-bold text-gray-900 dark:text-gray-100">
              {user.user_name} ({user.rank || "직급 미지정"}) — 실효 권한 미리보기
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-gray-200 dark:hover:bg-neutral-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <p className="text-xs text-gray-500 dark:text-neutral-400">
            개인 설정, 소속 부서 범위, 직급 매트릭스, 최고관리자 권한이 종합 반영된 최종 쓰기 허용 결과입니다.
          </p>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <p className="text-xs text-gray-500">실효 권한 분석 중...</p>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          ) : (
            <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto"><table className="w-full text-left text-xs">
                <thead className="bg-gray-100 dark:bg-neutral-800/80 text-gray-600 dark:text-neutral-400 font-semibold border-b border-gray-200 dark:border-neutral-800">
                  <tr>
                    <th className="py-2.5 px-4">업무 모듈</th>
                    <th className="py-2.5 px-4 text-center">최종 결과</th>
                    <th className="py-2.5 px-4 text-right">판정 근거</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                  {permissions.map((p) => (
                    <tr key={p.moduleKey} className="hover:bg-gray-50 dark:hover:bg-neutral-800/40">
                      <td className="py-3 px-4 font-medium text-gray-900 dark:text-gray-100">
                        {MODULE_LABELS[p.moduleKey] || p.moduleKey}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {p.allowed ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-bold text-[11px]">
                            허용 (ON)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-neutral-800 text-gray-500 dark:text-neutral-400 font-bold text-[11px]">
                            차단 (OFF)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-gray-500 dark:text-neutral-400">
                        {SOURCE_LABELS[p.source] || p.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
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
    </div>,
    document.body
  );
}
