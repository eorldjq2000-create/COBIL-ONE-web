import React from "react"

interface BranchesPermTabProps {
  companyBranches: string[]
  customPermissions: any
  setCustomPermissions: React.Dispatch<React.SetStateAction<any>>
}

export function BranchesPermTab({
  companyBranches,
  customPermissions,
  setCustomPermissions
}: BranchesPermTabProps) {
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">열람 허용할 지점을 선택해주세요. (미선택 시 본인 지점만 열람 가능)</p>
      {companyBranches.map((branch) => (
        <label
          key={branch}
          className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/50 rounded-xl cursor-pointer hover:bg-gray-100 dark:hover:bg-neutral-800 transition-colors"
        >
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
  )
}
