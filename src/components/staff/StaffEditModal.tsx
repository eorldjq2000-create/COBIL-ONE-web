import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { StaffUser, PermTab } from "@/hooks/useStaffManagement"
import { X, Loader2 } from "lucide-react"
import { useApiClient } from "@/lib/apiClient"
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions"

interface StaffEditModalProps {
  selectedPermissionsUser: StaffUser | null
  setSelectedPermissionsUser: (user: StaffUser | null) => void
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
  permTab: PermTab
  setPermTab: (tab: PermTab) => void
  isUpdatingPermissions: boolean
  handleSavePermissions: () => void
  companyBranches?: string[]
}

const WRITE_MODULES = [
  { key: "canWriteFinance",    label: "재무/회계" },
  { key: "canWriteSales",      label: "영업/수주" },
  { key: "canWriteProduction", label: "생산/MES" },
  { key: "canManageWarehouse", label: "창고/재고" },
  { key: "canApproveOrders",   label: "결재 승인" },
] as const;

export function StaffEditModal({
  selectedPermissionsUser,
  setSelectedPermissionsUser,
  customPermissions,
  setCustomPermissions,
  permTab,
  setPermTab,
  isUpdatingPermissions,
  handleSavePermissions,
  companyBranches = []
}: StaffEditModalProps) {
  const apiFetch = useApiClient();
  const [matrix, setMatrix] = useState<MatrixType | null>(null);
  const [isLoadingMatrix, setIsLoadingMatrix] = useState(false);

  useEffect(() => {
    if (!selectedPermissionsUser) return;
    setIsLoadingMatrix(true);
    apiFetch("/api/settings/rank-permissions")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setMatrix(data.matrix ?? {});
      })
      .catch((err) => console.error("[StaffEditModal] matrix fetch error:", err))
      .finally(() => setIsLoadingMatrix(false));
  }, [selectedPermissionsUser, apiFetch]);

  if (!selectedPermissionsUser) return null

  const userRank = selectedPermissionsUser.rank || "사원";

  const getRankMatrixValue = (key: string): boolean => {
    if (!matrix || !matrix[userRank]) return false;
    return (matrix[userRank] as any)?.[key] === true;
  };

  const handleWriteStateChange = (key: string, state: "default" | "allow" | "block") => {
    setCustomPermissions((prev: any) => {
      const next = { ...prev };
      if (state === "allow") {
        next[key] = true;
      } else if (state === "block") {
        next[key] = false;
      } else {
        delete next[key];
      }
      return next;
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-gray-200 dark:border-neutral-800 flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg text-gray-900 dark:text-white">
              {selectedPermissionsUser.user_name} 님 커스텀 권한 설정
            </h3>
            <p className="text-xs text-gray-500 font-mono">{selectedPermissionsUser.email} ({userRank})</p>
          </div>
          <button
            onClick={() => setSelectedPermissionsUser(null)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2">
            {[
              { id: 'modules', label: 'ERP 모듈 권한' },
              { id: 'branches', label: '지점 열람 권한' },
              { id: 'write', label: '쓰기 권한' },
            ].map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setPermTab(id as PermTab)}
                className={`py-2 px-4 text-xs font-bold border-b-2 transition-colors ${
                  permTab === id
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {permTab === 'modules' && (
            <div className="space-y-3">
              {[
                { key: 'canViewDashboard', label: '대시보드 열람' },
                { key: 'canViewScm', label: 'SCM / 자재 재고 관리' },
                { key: 'canViewProduction', label: '생산 / BOM 관리' },
                { key: 'canViewHr', label: 'HR / 인사 관리' },
                { key: 'canViewFinance', label: '재무 / 회계 관리' },
                { key: 'canViewSales', label: '영업 / 주문 관리' },
                { key: 'canViewLogistics', label: '물류 / 배송 관리' },
                { key: 'canViewCollaboration', label: '협업 / 메신저' },
                { key: 'canManageEmployeeId', label: '사번 관리 권한' },
                { key: 'canViewAllPayroll', label: '급여 전체 열람 권한 (경리팀 등)' }
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{label}</span>
                  <input
                    type="checkbox"
                    checked={
                      key === 'canManageEmployeeId'
                        ? customPermissions?.canManageEmployeeId === true
                        : key === 'canViewAllPayroll'
                          ? customPermissions?.canViewAllPayroll === true
                          : customPermissions?.[key] !== false
                    }
                    onChange={(e) =>
                      setCustomPermissions((prev: any) => ({
                        ...prev,
                        [key]: e.target.checked
                      }))
                    }
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          )}

          {permTab === 'branches' && (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">열람 허용할 지점을 선택해주세요. (미선택 시 본인 지점만 열람 가능)</p>
              {companyBranches.map((branch) => (
                <label key={branch} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{branch}</span>
                  <input
                    type="checkbox"
                    checked={customPermissions?.allowedBranches?.includes(branch) || false}
                    onChange={(e) => {
                      const current = customPermissions?.allowedBranches || []
                      const updated = e.target.checked
                        ? [...current, branch]
                        : current.filter((b: string) => b !== branch)
                      setCustomPermissions((prev: any) => ({
                        ...prev,
                        allowedBranches: updated
                      }))
                    }}
                    className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          )}

          {permTab === 'write' && (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">
                각 쓰기 기능에 대한 개별 권한을 설정합니다. 미설정 시 직급 매트릭스 기본값이 적용됩니다.
              </p>
              {isLoadingMatrix ? (
                <div className="flex items-center justify-center py-6 text-neutral-400 gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-xs">직급 매트릭스 로딩 중...</span>
                </div>
              ) : (
                WRITE_MODULES.map(({ key, label }) => {
                  const currentValue = customPermissions?.[key];
                  const rankDefault = getRankMatrixValue(key);
                  const selectedState: "default" | "allow" | "block" =
                    currentValue === true ? "allow" : currentValue === false ? "block" : "default";

                  return (
                    <div key={key} className="p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                          {label}
                        </span>
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          (직급 기준: <strong className={rankDefault ? "text-indigo-600 dark:text-indigo-400" : "text-gray-400"}>{rankDefault ? "허용" : "차단"}</strong>)
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-200/60 dark:bg-neutral-800 rounded-lg">
                        <button
                          type="button"
                          onClick={() => handleWriteStateChange(key, "default")}
                          className={`py-1 text-xs font-semibold rounded-md transition-all ${
                            selectedState === "default"
                              ? "bg-white dark:bg-neutral-700 text-gray-900 dark:text-white shadow-sm"
                              : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-300"
                          }`}
                        >
                          직급 기준
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWriteStateChange(key, "allow")}
                          className={`py-1 text-xs font-semibold rounded-md transition-all ${
                            selectedState === "allow"
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-300"
                          }`}
                        >
                          허용
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWriteStateChange(key, "block")}
                          className={`py-1 text-xs font-semibold rounded-md transition-all ${
                            selectedState === "block"
                              ? "bg-red-600 text-white shadow-sm"
                              : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-300"
                          }`}
                        >
                          차단
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-gray-200 dark:border-neutral-800 flex justify-end gap-2 bg-gray-50 dark:bg-neutral-900/50">
          <button
            onClick={() => setSelectedPermissionsUser(null)}
            className="px-4 py-2 text-xs font-bold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
          >
            취소
          </button>
          <button
            onClick={handleSavePermissions}
            disabled={isUpdatingPermissions}
            className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl transition-colors shadow-md shadow-indigo-500/20"
          >
            {isUpdatingPermissions ? "저장 중..." : "설정 저장"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

