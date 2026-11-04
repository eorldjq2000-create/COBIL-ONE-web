"use client"

import React from 'react'
import { Lock, X } from 'lucide-react'

interface CobilSecuritySectionProps {
  isPasswordModalOpen: boolean
  setIsPasswordModalOpen: (v: boolean) => void
  currentPassword: string
  setCurrentPassword: (v: string) => void
  newPassword: string
  setNewPassword: (v: string) => void
  confirmPassword: string
  setConfirmPassword: (v: string) => void
  isUpdatingPassword: boolean
  handleOpenPasswordModal: () => void
  handleUpdatePassword: (e: React.FormEvent) => void
}

export default function CobilSecuritySection({
  isPasswordModalOpen,
  setIsPasswordModalOpen,
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  isUpdatingPassword,
  handleOpenPasswordModal,
  handleUpdatePassword
}: CobilSecuritySectionProps) {
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <Lock className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
        보안 설정 (비밀번호 변경)
      </h2>
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-6 items-center justify-between">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white mb-1">안전한 비밀번호 변경</h3>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm">
            계정 보안 유지를 위해 주기적으로 비밀번호를 변경해 주세요.<br/>
            영문, 숫자, 특수문자를 혼합하여 6자리 이상으로 설정해야 합니다.
          </p>
        </div>
        <button 
          onClick={handleOpenPasswordModal}
          className="w-full md:w-auto whitespace-nowrap px-6 py-3 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
        >
          <Lock className="w-5 h-5" />
          비밀번호 변경하기
        </button>
      </div>

      {isPasswordModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Lock className="w-6 h-6 text-blue-500" />
                비밀번호 업데이트
              </h3>
              <button 
                onClick={() => setIsPasswordModalOpen(false)}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-full transition-colors bg-neutral-100 dark:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleUpdatePassword} className="p-6 space-y-4">
              <div>
                <label htmlFor="current-password" className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">현재 비밀번호</label>
                <input 
                  id="current-password"
                  type="password" 
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label htmlFor="new-password" className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">새 비밀번호</label>
                <input 
                  id="new-password"
                  type="password" 
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-neutral-500 mt-1">* 6자리 이상 설정</p>
              </div>
              <div>
                <label htmlFor="confirm-password" className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">새 비밀번호 확인</label>
                <input 
                  id="confirm-password"
                  type="password" 
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex gap-2 pt-2 shrink-0">
                <button 
                  type="button"
                  onClick={() => setIsPasswordModalOpen(false)}
                  disabled={isUpdatingPassword}
                  className="flex-1 py-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  type="submit"
                  disabled={isUpdatingPassword}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors disabled:opacity-50"
                >
                  {isUpdatingPassword ? "변경 중..." : "확인"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
