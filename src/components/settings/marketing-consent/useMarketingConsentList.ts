import { useState, useEffect } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { logPiiView, logPiiDownload } from "@/lib/audit/accessBeacon";
import { MarketingConsentUser, MarketingFilterStatus } from "./types";

export function useMarketingConsentList() {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  const [users, setUsers] = useState<MarketingConsentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<MarketingFilterStatus>("ALL");

  useEffect(() => {
    if (isLocalInstallMode() || !db || !appUser?.company_code) {
      setLoading(false);
      return;
    }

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
        void logPiiView('settings.marketing-consent', { ids: list.map((u) => u.uid).slice(0, 50) });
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
  const agreedRatio =
    totalCount > 0 ? Math.round((agreedCount / totalCount) * 100) : 0;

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
  const handleExportExcel = async () => {
    const exportList =
      statusFilter === "AGREED"
        ? users.filter((u) => u.marketing_consent)
        : filteredUsers;

    if (!(await logPiiDownload('dl.marketing-consent', { ids: exportList.map((u) => u.uid).slice(0, 50), count: exportList.length }))) return;

    const BOM = "\uFEFF";
    const headers = [
      "성명",
      "로그인 이메일",
      "소속 지점",
      "직급",
      "마케팅 동의여부",
      "동의 일시(KST)",
    ];

    const rows = exportList.map((u) => {
      let consentDateStr = "-";
      if (u.marketing_consent_date) {
        if (u.marketing_consent_date.toDate) {
          consentDateStr = u.marketing_consent_date
            .toDate()
            .toISOString()
            .replace("T", " ")
            .slice(0, 19);
        } else if (typeof u.marketing_consent_date === "string") {
          consentDateStr = u.marketing_consent_date
            .replace("T", " ")
            .slice(0, 19);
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

    const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join(
      "\n"
    );
    const blob = new Blob([BOM + csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `코빌원_마케팅_동의자_명단_${
      new Date().toISOString().split("T")[0]
    }.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(t("마케팅 동의자 명단이 엑셀로 성공적으로 추출되었습니다."));
  };

  return {
    users,
    filteredUsers,
    loading,
    totalCount,
    agreedCount,
    agreedRatio,
    currentMonthAgreedCount,
    searchKeyword,
    setSearchKeyword,
    statusFilter,
    setStatusFilter,
    handleExportExcel,
  };
}
