"use client";

import React, { useState, useEffect } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Megaphone, Search, Download, CheckCircle2, XCircle, Users, Percent, Calendar } from "lucide-react";
import { toast } from "sonner";

interface MarketingConsentUser {
  uid: string;
  user_name: string;
  email: string;
  branch?: string;
  rank?: string;
  marketing_consent: boolean;
  marketing_consent_date?: any;
  joined_at?: any;
}

export default function MarketingConsentCenter() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  
  const [users, setUsers] = useState<MarketingConsentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "AGREED" | "DISAGREED">("ALL");

  useEffect(() => {
    if (!appUser?.company_code) return;

    setLoading(true);
    const q = query(
      collection(db, "Users"),
      where("company_code", "==", appUser.company_code)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((doc) => {
          const d = doc.data();
          return {
            uid: doc.id,
            user_name: d.user_name || "사원",
            email: d.email || "",
            branch: d.branch || "본사",
            rank: d.rank || "사원",
            marketing_consent: !!d.marketing_consent,
            marketing_consent_date: d.marketing_consent_date || null,
            joined_at: d.joined_at || null,
          };
        });
        setUsers(list);
        setLoading(false);
      },
      (err) => {
        console.error("[MARKETING_CENTER_ERR]", err);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [appUser?.company_code]);

  // 통계 계산
  const totalCount = users.length;
  const agreedCount = users.filter((u) => u.marketing_consent).length;
  const agreedRatio = totalCount > 0 ? Math.round((agreedCount / totalCount) * 100) : 0;

  // 당월 신규 동의자 수
  const currentMonthStr = new Date().toISOString().slice(0, 7); // YYYY-MM
  const currentMonthAgreedCount = users.filter((u) => {
    if (!u.marketing_consent || !u.marketing_consent_date) return false;
    let dateStr = "";
    if (u.marketing_consent_date.toDate) {
      dateStr = u.marketing_consent_date.toDate().toISOString();
    } else if (typeof u.marketing_consent_date === "string") {
      dateStr = u.marketing_consent_date;
    }
    return dateStr.startsWith(currentMonthStr);
  }).length;

  // 필터링된 목록
  const filteredUsers = users.filter((u) => {
    // 1. 상태 필터
    if (statusFilter === "AGREED" && !u.marketing_consent) return false;
    if (statusFilter === "DISAGREED" && u.marketing_consent) return false;

    // 2. 검색어 필터
    if (searchKeyword.trim()) {
      const kw = searchKeyword.toLowerCase();
      return (
        u.user_name.toLowerCase().includes(kw) ||
        u.email.toLowerCase().includes(kw) ||
        (u.branch && u.branch.toLowerCase().includes(kw))
      );
    }
    return true;
  });

  // 엑셀 추출 함수
  const handleExportExcel = () => {
    const BOM = "\uFEFF";
    const headers = ["성명", "로그인 이메일", "소속 지점", "직급", "마케팅 동의여부", "동의 일시(KST)"];
    
    const exportList = statusFilter === "AGREED" ? users.filter(u => u.marketing_consent) : filteredUsers;

    const rows = exportList.map((u) => {
      let consentDateStr = "-";
      if (u.marketing_consent_date) {
        if (u.marketing_consent_date.toDate) {
          consentDateStr = u.marketing_consent_date.toDate().toISOString().replace("T", " ").slice(0, 19);
        } else if (typeof u.marketing_consent_date === "string") {
          consentDateStr = u.marketing_consent_date.replace("T", " ").slice(0, 19);
        }
      }
      return [
        u.user_name,
        u.email,
        u.branch || "본사",
        u.rank || "사원",
        u.marketing_consent ? "동의" : "미동의",
        consentDateStr,
      ];
    });

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `코빌원_마케팅_동의자_명단_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(t("마케팅 동의자 명단이 엑셀로 성공적으로 추출되었습니다."));
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-gradient-to-r from-blue-950 via-indigo-900 to-slate-900 p-6 rounded-3xl text-white shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase tracking-wider">
            <Megaphone className="w-4 h-4 text-amber-400" />
            <span>{t("독립 관리자 툴")}</span>
          </div>
          <h2 className="text-xl font-extrabold tracking-tight">
            {t("마케팅 동의 관리 센터")}
          </h2>
          <p className="text-xs text-blue-200/80">
            {t("회사 등록 사용자의 마케팅 정보 수신 동의 현황을 실시간으로 관리하고 엑셀로 추출합니다.")}
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-500 hover:bg-blue-400 text-white font-bold text-xs rounded-2xl transition-all shadow-md active:scale-95 border border-blue-400/50"
        >
          <Download className="w-4 h-4" />
          <span>{t("📢 마케팅 동의자 명단 엑셀 다운로드")}</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
            <span>{t("전체 회원 수")}</span>
            <Users className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-black text-neutral-900 dark:text-white">
            {totalCount.toLocaleString()} {t("명")}
          </p>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
            <span>{t("마케팅 동의자 수 (동의율)")}</span>
            <Percent className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {agreedCount.toLocaleString()} {t("명")}
            </span>
            <span className="text-xs font-bold text-emerald-500">
              ({agreedRatio}%)
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-2">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-bold">
            <span>{t("이번 달 신규 동의")}</span>
            <Calendar className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
            {currentMonthAgreedCount.toLocaleString()} {t("명")}
          </p>
        </div>
      </div>

      {/* Control Bar: Filter Tabs & Search */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setStatusFilter("ALL")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "ALL"
                ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("전체")} ({totalCount})
          </button>

          <button
            onClick={() => setStatusFilter("AGREED")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "AGREED"
                ? "bg-emerald-500 text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("동의자만")} ({agreedCount})
          </button>

          <button
            onClick={() => setStatusFilter("DISAGREED")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "DISAGREED"
                ? "bg-neutral-700 text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("미동의자")} ({totalCount - agreedCount})
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder={t("성명 또는 이메일 검색...")}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Dedicated Marketing List Table */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200/80 dark:border-neutral-800 text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                <th className="px-5 py-3.5">{t("성명")}</th>
                <th className="px-5 py-3.5">{t("로그인 이메일")}</th>
                <th className="px-5 py-3.5">{t("지점 / 직급")}</th>
                <th className="px-5 py-3.5 text-center">{t("마케팅 동의 상태")}</th>
                <th className="px-5 py-3.5 text-right">{t("동의 일시(KST)")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60 text-xs font-medium">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-neutral-400 font-bold">
                    {t("마케팅 동의 명단을 불러오는 중...")}
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-neutral-400 font-bold">
                    {t("조회된 마케팅 동의자가 없습니다.")}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  let consentDateStr = "-";
                  if (u.marketing_consent_date) {
                    if (u.marketing_consent_date.toDate) {
                      consentDateStr = u.marketing_consent_date.toDate().toISOString().replace("T", " ").slice(0, 16);
                    } else if (typeof u.marketing_consent_date === "string") {
                      consentDateStr = u.marketing_consent_date.replace("T", " ").slice(0, 16);
                    }
                  }

                  return (
                    <tr key={u.uid} className="hover:bg-neutral-50/80 dark:hover:bg-neutral-850/50 transition-colors">
                      <td className="px-5 py-3.5 font-bold text-neutral-900 dark:text-white">
                        {u.user_name}
                      </td>
                      <td className="px-5 py-3.5 text-neutral-600 dark:text-neutral-300 font-mono text-[11px]">
                        {u.email}
                      </td>
                      <td className="px-5 py-3.5 text-neutral-500">
                        <span className="font-semibold text-neutral-700 dark:text-neutral-300">{u.branch}</span> / {u.rank}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        {u.marketing_consent ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-bold text-[11px] rounded-full border border-emerald-200/60 dark:border-emerald-800/50">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {t("동의 완료")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 font-semibold text-[11px] rounded-full">
                            <XCircle className="w-3.5 h-3.5" />
                            {t("미동의")}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-[11px] text-neutral-500">
                        {consentDateStr}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
