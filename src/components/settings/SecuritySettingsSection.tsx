"use client"

import React from 'react'
import { Lock } from 'lucide-react'

interface SecuritySettingsSectionProps {
  currentPassword: string
  setCurrentPassword: (v: string) => void
  newPassword: string
  setNewPassword: (v: string) => void
  confirmPassword: string
  setConfirmPassword: (v: string) => void
  isChangingPassword: boolean
  handleChangePassword: (e: React.FormEvent) => void
}

export default function SecuritySettingsSection({
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  isChangingPassword,
  handleChangePassword
}: SecuritySettingsSectionProps) {
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <Lock className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        보안 설정 (비밀번호 변경)
      </h2>
      <form onSubmit={handleChangePassword} className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
        <div className="space-y-4 max-w-sm">
          <div>
            <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">현재비번</label>
            <input 
              type="password" 
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">바꿀비번</label>
            <input 
              type="password" 
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-xs text-neutral-500 mt-1">* 특수문자(!@#$ 등) 최소 1개 포함 필수</p>
          </div>
          <div>
            <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">바꿀비번재확인</label>
            <input 
              type="password" 
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
          <button 
            type="submit"
            disabled={isChangingPassword}
            className="px-5 py-2 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-sm"
          >
            {isChangingPassword ? "변경 중..." : "비밀번호 변경"}
          </button>
        </div>
      </form>
    </section>
  )
}
