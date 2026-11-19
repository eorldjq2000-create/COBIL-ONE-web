import React from "react"
import { Loader2 } from "lucide-react"
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions"

export const WRITE_MODULES = [
  { key: "canWriteFinance",    label: "재무/회계" },
  { key: "canWriteSales",      label: "영업/수주" },
  { key: "canWritePurchase",   label: "구매/발주" },
  { key: "canWriteLogistics",  label: "물류/출하" },
  { key: "canWriteProduction", label: "생산/MES" },
  { key: "canManageWarehouse", label: "창고/재고" },
  { key: "canApproveOrders",   label: "결재 승인" },
] as const

interface WritePermTabProps {
  isLoadingMatrix: boolean
  matrix: MatrixType | null
  userRank: string
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
}

export function WritePermTab({
  isLoadingMatrix,
  matrix,
  userRank,
  customPermissions,
  setCustomPermissions
}: WritePermTabProps) {
  const getRankMatrixValue = (key: string): boolean => {
    if (!matrix || !(userRank in matrix)) return false
    return (matrix as Record<string, any>)[userRank]?.[key] === true
  }

  const handleWriteStateChange = (key: string, state: "default" | "allow" | "block") => {
    setCustomPermissions((prev: any) => {
      const next = { ...prev }
      if (state === "allow") {
        next[key] = true
      } else if (state === "block") {
        next[key] = false
      } else {
        delete next[key]
      }
      return next
    })
  }

  return (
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
          const currentValue = customPermissions?.[key]
          const rankDefault = getRankMatrixValue(key)
          const selectedState: "default" | "allow" | "block" =
            currentValue === true ? "allow" : currentValue === false ? "block" : "default"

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
          )
        })
      )}
    </div>
  )
}
