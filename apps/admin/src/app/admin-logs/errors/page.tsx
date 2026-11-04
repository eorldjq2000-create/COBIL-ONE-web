"use client";

import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, onSnapshot, where } from "firebase/firestore";
import { AlertTriangle, Download, Search } from "lucide-react";
import { ErrorLog } from "./errorLogTypes";
import { exportErrorLogsCsv } from "./errorLogExport";
import { ErrorLogCard } from "./ErrorLogCard";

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
      const parsed = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      })) as ErrorLog[];
      setLogs(parsed);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [startDate]);

  if (loading) {
    return <div className="p-8 text-center text-neutral-500">에러 로그를 불러오는 중입니다...</div>;
  }

  const filteredLogs = logs.filter(log => {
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

    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const searchTargets = [
      log.message,
      log.url,
      log.userId,
      log['companyCode'],
      log.company_code,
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
          onClick={() => exportErrorLogsCsv(logs)}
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
            <ErrorLogCard key={log.id} log={log} />
          ))}
        </div>
      )}
    </div>
  );
}
