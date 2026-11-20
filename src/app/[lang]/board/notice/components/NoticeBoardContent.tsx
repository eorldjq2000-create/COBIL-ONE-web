"use client";

import React, { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Megaphone, Plus, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { NoticeCard } from "../NoticeCard";
import { NoticeModal } from "../NoticeModal";
import { useNotices } from "../useNotices";
import { canWriteNotice, canPostCompanyWideNotice } from "@/lib/noticePermission";

export default function NoticeBoardContent() {
  const { t, lang } = useLanguage();
  const { appUser } = useAuth();
  const { notices, users, loading, saving, handleDelete, handleTogglePin, updateFlags, publish, refetch } = useNotices(appUser?.company_code ?? undefined);
  
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  
  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<any>(null);

  const canWrite = canWriteNotice(appUser) || appUser?.role === "master" || appUser?.role === "admin";
  const canPostGlobal = canPostCompanyWideNotice(appUser) || appUser?.role === "master" || appUser?.role === "admin";

  const formatDate = (timestamp: any) => {
    if (!timestamp) return "";
    try {
      const d: Date = typeof timestamp?.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
      return isNaN(d.getTime()) ? "" : `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch { return ""; }
  };

  const filteredNotices = notices.filter(notice => {
    if (!notice.is_pinned && selectedMonth) {
      const dateObj = notice.created_at ? new Date(notice.created_at) : new Date();
      const derivedMonth = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
      if (derivedMonth !== selectedMonth) return false;
    }
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      const authorName = users[notice.author_id]?.name || "";
      return (notice.title || "").toLowerCase().includes(term) || authorName.toLowerCase().includes(term);
    }
    return true;
  });

  const totalPages = Math.ceil(filteredNotices.length / itemsPerPage);
  const paginatedNotices = filteredNotices.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <Megaphone className="w-8 h-8 text-blue-600 shrink-0" />
            <h1 className="text-3xl font-bold bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent break-keep whitespace-nowrap">
              {t('사내 공지게시판')}
            </h1>
          </div>
          <p className="text-neutral-500 mt-2 font-medium break-keep">{t('조직의 중요한 소식과 업데이트를 확인하세요.')}</p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto shrink-0">
          <input 
            type="month" 
            value={selectedMonth}
            onChange={(e) => { setSelectedMonth(e.target.value); setCurrentPage(1); }}
            className="w-full sm:w-auto px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm transition-all text-sm font-medium"
          />
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input 
              type="text" 
              placeholder={t('제목, 내용, 작성자 검색...')} 
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              className="w-full pl-10 pr-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm transition-all"
            />
          </div>
          {canWrite && (
            <button 
              onClick={() => { setEditingNotice(null); setIsModalOpen(true); }}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-bold transition-colors shadow-lg shadow-blue-500/20"
            >
              <Plus className="w-5 h-5" />
              {t('공지 작성')}
            </button>
          )}
        </div>
      </header>

      <div className="w-full">
        {loading ? (
          <div className="p-12 text-center text-neutral-500 font-medium bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">{t('불러오는 중...')}</div>
        ) : filteredNotices.length === 0 ? (
          <div className="p-12 text-center text-neutral-500 font-medium bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">{t('검색 결과가 없습니다.')}</div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6">
              {paginatedNotices.map(notice => (
                <NoticeCard
                  key={notice.id}
                  notice={notice}
                  isExpanded={!!expanded[notice.id]}
                  onToggleExpand={() => setExpanded(prev => ({ ...prev, [notice.id]: !prev[notice.id] }))}
                  onTogglePin={(e) => handleTogglePin(notice.id, !!notice.is_pinned, e)}
                  onDelete={(e) => handleDelete(notice.id, e)}
                  isAuthorOrMaster={(Boolean(appUser?.member_id) && appUser?.member_id === notice.author_id) || appUser?.role === "master"}
                  authorDisplayRank={notice.author_rank || (appUser?.role === "master" ? t("대표") : t("사원"))}
                  authorName={users[notice.author_id]?.name}
                  formattedDate={formatDate(notice.created_at)}
                  lang={lang}
                  saving={saving}
                  onEdit={() => { setEditingNotice(notice); setIsModalOpen(true); }}
                  onPublish={() => publish(notice)}
                  onToggleGlobal={() => updateFlags(notice.id, { is_global: !notice.is_global })}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex justify-center items-center gap-2 pt-6">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={currentPage === 1}
                  className="p-2 rounded-xl hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-neutral-600 dark:text-neutral-400"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setCurrentPage(i + 1)}
                      className={`w-10 h-10 rounded-xl font-bold transition-all ${
                        currentPage === i + 1 
                          ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" 
                          : "hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <button 
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className="p-2 rounded-xl hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-neutral-600 dark:text-neutral-400"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <NoticeModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditingNotice(null); }}
        notice={editingNotice ?? undefined}
        onSaved={refetch}
        canPostGlobal={!!canPostGlobal}
        company_code={appUser?.company_code ?? undefined}
        userName={appUser?.user_name ?? undefined}
        userRank={appUser?.rank ?? undefined}
        userRole={appUser?.role ?? undefined}
        userUid={appUser?.uid ?? undefined}
      />
    </main>
  );
}
