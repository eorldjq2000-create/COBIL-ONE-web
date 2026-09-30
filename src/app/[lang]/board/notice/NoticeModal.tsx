"use client"

import { useState } from "react"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext"
import ModalPortal from "@/components/common/ModalPortal"

interface NoticeModalProps {
  isOpen: boolean
  onClose: () => void
  canPostGlobal: boolean
  company_code?: string
  userName?: string
  userRank?: string
  userRole?: string
  userUid?: string
}

export function NoticeModal({
  isOpen,
  onClose,
  canPostGlobal,
  company_code,
  userName,
  userRank,
  userRole,
  userUid,
}: NoticeModalProps) {
  const { t } = useLanguage()
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [isGlobal, setIsGlobal] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return
    if (!company_code || !db) return

    setIsSubmitting(true)
    try {
      await addDoc(collection(db, "Companies", company_code, "Notices"), {
        company_code,
        title: title.trim(),
        content: content.trim(),
        is_global: canPostGlobal ? isGlobal : false,
        author_name: userName,
        author_rank: userRank || (userRole === "master" ? "대표" : "사원"),
        author_uid: userUid,
        created_at: serverTimestamp(),
      })
      toast.success("공지가 등록되었습니다.")
      onClose()
      setTitle("")
      setContent("")
      setIsGlobal(false)
    } catch (err) {
      console.error(err)
      toast.error("등록 실패")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-2xl p-6">
        <h2 className="text-2xl font-bold mb-6 text-neutral-900 dark:text-white">{t('새 공지사항 작성')}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="noticemodal-input-1" className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
            <input id="noticemodal-input-1" 
              type="text" 
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label htmlFor="noticemodal-textarea-2" className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('내용')}</label>
            <textarea id="noticemodal-textarea-2" 
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 resize-none"
              required
            />
          </div>
          
          {canPostGlobal && (
            <label className="flex items-center gap-2 cursor-pointer p-3 border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 rounded-xl">
              <input 
                type="checkbox" 
                checked={isGlobal}
                onChange={(e) => setIsGlobal(e.target.checked)}
                className="w-4 h-4 text-red-600 rounded border-red-300 focus:ring-red-500"
              />
              <span className="font-bold text-red-700 dark:text-red-400 text-sm">{t('상단 배너에 노출되는 전체공지로 등록 (부장/이사/대표 전용)')}</span>
            </label>
          )}

          <div className="flex gap-3 pt-4">
            <button 
              type="button"
              onClick={onClose}
              className="flex-1 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl"
            >
              {t('취소')}
            </button>
            <button 
              type="submit"
              disabled={isSubmitting || !title.trim() || !content.trim()}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-50"
            >
              {isSubmitting ? "등록 중..." : "등록하기"}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
