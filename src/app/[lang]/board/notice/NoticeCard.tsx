"use client"

import { Pin, Trash2, ChevronDown, ChevronUp, User, Calendar } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { AutoTranslateBadge } from "@/components/common/AutoTranslateBadge"
import { Notice } from "./types"

interface NoticeCardProps {
  notice: Notice
  isExpanded: boolean
  onToggleExpand: () => void
  onTogglePin: (e: React.MouseEvent) => void
  onDelete: (e: React.MouseEvent) => void
  isAuthorOrMaster: boolean
  authorDisplayRank: string
  formattedDate: string
  lang?: string
}

export function NoticeCard({
  notice,
  isExpanded,
  onToggleExpand,
  onTogglePin,
  onDelete,
  isAuthorOrMaster,
  authorDisplayRank,
  formattedDate,
  lang,
}: NoticeCardProps) {
  const { t } = useLanguage()

  return (
    <div 
      onClick={onToggleExpand}
      className="group relative bg-white dark:bg-neutral-900 p-8 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden cursor-pointer"
    >
      {/* Decoration */}
      <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-blue-100 to-transparent dark:from-blue-900/20 opacity-50 rounded-bl-full pointer-events-none transition-transform group-hover:scale-110" />
      {notice.is_global && (
        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-red-500 to-orange-500" />
      )}

      <div>
        <div className={`flex justify-between items-start relative z-10 ${isExpanded ? 'mb-0' : 'mb-6'}`}>
          <div className="flex flex-wrap items-center gap-3 pr-4">
            {notice.is_pinned && (
              <span className="flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 text-sm font-bold rounded-full shadow-sm">
                <Pin className="w-3.5 h-3.5 fill-current" /> {t('상단고정')}
              </span>
            )}
            {notice.is_global && (
              <span className="px-3 py-1 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 text-sm font-bold rounded-full shadow-sm">
                {t('전체공지')}
              </span>
            )}
            <h3 className="text-xl md:text-2xl font-bold text-neutral-900 dark:text-white leading-tight tracking-tight">{notice.title}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isAuthorOrMaster && (
              <>
                <button 
                  onClick={onTogglePin}
                  className={`p-2 rounded-xl transition-colors ${
                    notice.is_pinned 
                      ? "text-blue-600 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40" 
                      : "text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                  }`}
                  title={notice.is_pinned ? "고정 해제" : "상단 고정"}
                >
                  <Pin className={`w-5 h-5 ${notice.is_pinned ? "fill-current" : ""}`} />
                </button>
                <button 
                  onClick={onDelete}
                  className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
                  title={t('삭제')}
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </>
            )}
            <button className="p-2 text-neutral-400 group-hover:text-neutral-600 dark:group-hover:text-neutral-300 transition-colors">
              {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
            </button>
          </div>
        </div>
        
        {isExpanded && (
          <div className="text-lg text-neutral-700 dark:text-neutral-300 leading-relaxed mt-6 mb-8 relative z-10 font-normal border-t border-neutral-100 dark:border-neutral-800 pt-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
              <span className="text-xs font-bold text-neutral-400">{t('공지 본문 자동 번역 (DeepL / Papago i18n)')}</span>
              <AutoTranslateBadge text={notice.content} sourceLang="ko" targetLang={lang || 'en'} />
            </div>
            <div className="whitespace-pre-wrap">
              {notice.content}
            </div>
          </div>
        )}
      </div>

      <div className={`flex items-center gap-6 mt-auto border-neutral-100 dark:border-neutral-800 text-sm font-bold text-neutral-500 dark:text-neutral-400 relative z-10 ${isExpanded ? '' : 'pt-6 border-t'}`}>
        <div className="flex items-center gap-1.5 text-xs text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-full shrink-0">
          <User className="w-4 h-4 text-blue-500" /> 
          {notice.author_name} <span className="font-medium opacity-80">{authorDisplayRank}</span>
        </div>
        <span className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-lg">
          <Calendar className="w-4 h-4 text-emerald-500" /> {formattedDate}
        </span>
      </div>
    </div>
  )
}
