"use client"

import React, { useState, useEffect } from 'react'
import { doc, getDoc } from 'firebase/firestore'
import { db, auth } from '@/lib/firebase'
import { toast } from 'sonner'
import { ShieldCheck } from 'lucide-react'
import { AppUser } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'

interface Props {
  appUser: AppUser | null
}

const RANK_OPTIONS = [
  { level: 1, label: '사원' },
  { level: 2, label: '주임' },
  { level: 3, label: '대리' },
  { level: 4, label: '과장' },
  { level: 5, label: '차장' },
  { level: 6, label: '부장' },
  { level: 7, label: '지점장' },
  { level: 8, label: '이사' },
]

export default function PermissionPolicySection({ appUser }: Props) {
  const { t } = useLanguage()
  const [defaultRank, setDefaultRank] = useState<number>(4)
  const [isSaving, setIsSaving] = useState(false)

  // 오직 대표(master), 최고관리자(admin), 지점장(7등급 이상)만 접근 가능
  const canManagePolicy = appUser?.role === 'master' || appUser?.role === 'admin' || (appUser?.permission_level || 1) >= 7
  
  useEffect(() => {
    const fetchPolicy = async () => {
      if (!appUser?.company_code || !canManagePolicy) return
      try {
        const docRef = doc(db, 'Companies', appUser.company_code)
        const snap = await getDoc(docRef)
        if (snap.exists() && snap.data().permissionSettings?.defaultWriteRankLevel) {
          setDefaultRank(snap.data().permissionSettings.defaultWriteRankLevel)
        }
      } catch (err) {
        console.error(err)
      }
    }
    fetchPolicy()
  }, [appUser?.company_code, canManagePolicy])

  const handleSave = async () => {
    if (!appUser?.company_code) return
    setIsSaving(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      const res = await fetch("/api/settings/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ default_staff_permissions: defaultRank })
      })
      if (!res.ok) throw new Error("API 요청 실패")
      toast.success(t('기본 쓰기 권한 정책이 저장되었습니다.'))
    } catch (err) {
      console.error(err)
      toast.error(t('저장에 실패했습니다.'))
    } finally {
      setIsSaving(false)
    }
  }

  if (!canManagePolicy) return null

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 mb-4 shadow-sm relative overflow-hidden group">
      <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 dark:bg-indigo-900/10 rounded-bl-full -mr-16 -mt-16 transition-transform group-hover:scale-110" />
      
      <div className="relative z-10">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl shadow-sm">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-gray-900 dark:text-white">{t('기본 쓰기 권한 정책 설정')}</h3>
            <p className="text-xs text-gray-500 mt-0.5">{t('명시적 승인 없이 쓰기(등록/수정) 권한을 자동으로 가질 최소 직급을 선택하세요.')}</p>
          </div>
        </div>

        <div className="bg-gray-50 dark:bg-neutral-800/50 rounded-lg p-4 mb-4 text-xs text-gray-600 dark:text-neutral-400 leading-relaxed border border-gray-100 dark:border-neutral-800">
          * {t('이 직급 이상의 직원은 재무 전표 작성, 생산 지시, 영업 발주서 생성 등 핵심 쓰기 권한이 기본으로 허용됩니다.')}<br/>
          * {t('개별 직원의 권한을 뺏거나 주는 것은 [인사/조직] ➔ [직원 관리] 메뉴에서 개별 설정이 우선 적용됩니다.')}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <label className="text-sm font-semibold text-gray-700 dark:text-neutral-300">{t('최소 허용 직급:')}</label>
          <select 
            value={defaultRank}
            onChange={(e) => setDefaultRank(Number(e.target.value))}
            className="flex-1 bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition"
          >
            {RANK_OPTIONS.map(opt => (
              <option key={opt.level} value={opt.level}>{t(opt.label)} ({opt.level}{t('등급')}) {t('이상')}</option>
            ))}
          </select>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 bg-gray-900 hover:bg-black dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 text-sm font-bold rounded-lg shadow-sm disabled:opacity-50 transition shrink-0"
          >
            {isSaving ? t('저장 중...') : t('저장하기')}
          </button>
        </div>
      </div>
    </div>
  )
}
