"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, where, Timestamp } from "firebase/firestore";
import { AlertTriangle, Download, Calendar, Monitor, User, Hash, Search } from "lucide-react";
import { formatKstDateTime, formatKstDate } from "@/lib/kst";

interface ErrorLog {
  id: string;
  errorHash: string;
  message: string;
  stack: string;
  url: string;
  ip: string;
  userAgent: string;
  userId: string;
  companyCode: string;
  count: number;
  createdAt: Timestamp;
  lastSeenAt: Timestamp;
}

export default function ErrorLogsPage() {
  const [logs, setLogs] = useState<ErrorLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  useEffect(() => {
    let q = query(
      collection(db, "SystemLogs"),
      where("type", "==", "client_error"),
      orderBy("lastSeenAt", "desc")
    );

    // ③ 백엔드 레벨 1차 날짜 필터링 (비용/성능 최적화)
    if (startDate) {
      const startOfDay = new Date(startDate);
      startOfDay.setHours(0, 0, 0, 0);
      q = query(
        collection(db, "SystemLogs"),
        where("type", "==", "client_error"),
        where("lastSeenAt", ">=", startOfDay),
        orderBy("lastSeenAt", "desc")
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const parsed = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ErrorLog[];
      setLogs(parsed);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [startDate]);

  const handleExportCSV = () => {
    if (logs.length === 0) return;
    
    const headers = ["Error Message", "URL", "Count", "Company Code", "User ID", "IP", "User Agent", "First Seen", "Last Seen"];
    const rows = logs.map(l => [
      `"${(l.message || "").replace(/"/g, '""')}"`,
      `"${(l.url || "").replace(/"/g, '""')}"`,
      l.count || 1,
      l.companyCode || "-",
      l.userId || "-",
      l.ip || "-",
      `"${(l.userAgent || "").replace(/"/g, '""')}"`,
      formatKstDateTime(l.createdAt, 'locale') || "-",
      formatKstDateTime(l.lastSeenAt, 'locale') || "-"
    ]);

    const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `error_logs_${formatKstDate(new Date())}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return <div className="p-8 text-center text-neutral-500">에러 로그를 불러오는 중입니다...</div>;
  }

  // ① endDate 시간 보정 및 ② Null Safety 전체 검색 적용
  const filteredLogs = logs.filter(log => {
    // 1. 날짜 범위 확인 (endDate까지 포괄)
    let isWithinDate = true;
    if (startDate || endDate) {
      const logTime = log.lastSeenAt?.seconds ? log.lastSeenAt.seconds * 1000 : new Date(log.lastSeenAt as any).getTime();
      const start = startDate ? new Date(startDate).setHours(0, 0, 0, 0) : -Infinity;
      const end = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : Infinity;
      if (logTime < start || logTime > end) {
        isWithinDate = false;
      }
    }
    
    if (!isWithinDate) return false;

    // 2. 검색어 확인 (Null Safety)
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const searchTargets = [
      log.message,
      log.url,
      log.userId,
      log.companyCode,
      log.ip,
      log.userAgent,
      log.stack,
      log.errorHash
    ];
    return searchTargets.some(field => field?.toLowerCase().includes(term));
  });

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-red-500" />
            고객 에러 로그 모니터링
          </h1>
          <p className="text-sm text-neutral-500 mt-1">프론트엔드 및 런타임 환경에서 발생한 클라이언트 에러를 실시간으로 추적합니다.</p>
        </div>
        <button 
          onClick={handleExportCSV}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          <Download className="w-4 h-4" />
          CSV 내보내기
        </button>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl shadow-sm border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <input 
            type="date" 
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
          <span className="text-neutral-400">~</span>
          <input 
            type="date" 
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm text-neutral-700 dark:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input 
            type="text" 
            placeholder="에러 내용, 사용자, IP, URL 전체 검색..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg focus:ring-2 focus:ring-blue-500/50 outline-none transition-all text-sm"
          />
        </div>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          <p className="text-neutral-500">수집된 에러 로그가 없습니다. (시스템이 안정적입니다 🎉)</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredLogs.map(log => (
            <div key={log.id} className="bg-white dark:bg-neutral-900 rounded-2xl p-5 border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3">
              
              <div className="flex justify-between items-start gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded text-xs font-bold">
                      {log.count > 1 ? `발생 ${log.count}회` : '최초 발생'}
                    </span>
                    <span className="text-xs text-neutral-500 font-mono truncate">{log.errorHash}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-white break-all">
                    {log.message}
                  </h3>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs text-neutral-500 flex items-center justify-end gap-1 mb-1">
                    <Calendar className="w-3 h-3" />
                    최근: {formatKstDateTime(log.lastSeenAt, 'locale') || '-'}
                  </div>
                  <div className="text-xs text-neutral-400">
                    최초: {formatKstDateTime(log.createdAt, 'locale') || '-'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-neutral-50 dark:bg-neutral-950 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800">
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <Monitor className="w-4 h-4 text-neutral-400 shrink-0" />
                    <span className="text-neutral-600 dark:text-neutral-300 truncate" title={log.userAgent}>{log.userAgent}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-4 h-4 text-neutral-400 font-bold shrink-0">IP</span>
                    <span className="text-neutral-600 dark:text-neutral-300">{log.ip}</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex gap-2 items-center">
                    <User className="w-4 h-4 text-neutral-400 shrink-0" />
                    <span className="text-neutral-600 dark:text-neutral-300">
                      {log.companyCode !== 'anonymous' ? `${log.companyCode} / ` : ''}{log.userId}
                    </span>
                  </div>
                  <div className="flex gap-2 items-center">
                    <Hash className="w-4 h-4 text-neutral-400 shrink-0" />
                    <a href={log.url} target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline truncate">
                      {log.url}
                    </a>
                  </div>
                </div>
              </div>

              {log.stack && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 font-medium">
                    스택 트레이스 (Stack Trace) 보기
                  </summary>
                  <pre className="mt-2 p-3 bg-neutral-900 text-neutral-300 rounded-xl overflow-x-auto whitespace-pre-wrap break-all">
                    {log.stack}
                  </pre>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
