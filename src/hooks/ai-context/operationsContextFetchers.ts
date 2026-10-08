import { collection, getDocs, limit, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { AppUser } from "@/contexts/AuthContext";
import { normalizeSalesOrder } from "@/lib/sales/salesAggregation";
import { getScopedDocs } from "@/lib/branch/clientScope";

const formatCurrency = (val: number | string | null | undefined) => Number(val || 0).toLocaleString();

export async function fetchMeetingsContext(cc: string, appUser: AppUser | null): Promise<string> {
  try {
    const snap = await getDocs(collection(db, "Companies", cc, "Meetings"));
    const allMeetings = snap.docs.map(doc => doc.data() as {
      participants?: string[];
      created_by?: string;
      created_by_name?: string;
      status?: string;
      title?: string;
    });
    const isMaster = appUser?.role === 'master' || appUser?.role === 'admin';
    const visibleMeetings = allMeetings.filter((m) => {
      const isPublic = !m.participants || m.participants.length === 0;
      return isPublic || m.created_by === appUser?.uid || m.participants?.includes(appUser?.uid || '') || isMaster;
    });
    const recent = visibleMeetings.filter((m) => m.status === 'ongoing').slice(0, 5);
    if (recent.length > 0) {
      const details = recent.map((m) => `[제목: ${m.title || '무제'}, 생성자: ${m.created_by_name || '미지정'}]`).join(", ");
      return `* [ERP 회의 일정] 진행중인 회의: ${recent.length}건 (${details})\n`;
    }
  } catch (e) {
    console.error("ERP 회의 RAG 실패:", e);
  }
  return "";
}

export async function fetchShipmentsContext(cc: string, hasPermission: (module: string) => boolean): Promise<string> {
  if (!hasPermission("sales") && !hasPermission("warehouse")) {
    return "* [권한 거부] 영업 및 창고 데이터 열람 권한이 없어 출하 정보를 볼 수 없습니다.\n";
  }
  try {
    const snap = await getScopedDocs(collection(db, "Companies", cc, "Shipments"));
    const shipments = snap.docs.map(doc => doc.data() as {
      invoice_no?: string;
      status_history?: { status?: string }[];
    });
    const pending = shipments.filter((s) => s.status_history && s.status_history[s.status_history.length - 1]?.status !== "DELIVERED");
    if (pending.length > 0) {
      const details = pending.slice(0, 3).map((s) => `[송장: ${s.invoice_no || '미지정'}, 상태: ${s.status_history?.[s.status_history.length - 1]?.status || 'READY'}]`).join(", ");
      return `* [ERP 출하배송] 진행 중인 출하 건: ${pending.length}건 (${details})\n`;
    }
  } catch (e) {
    console.error("ERP 출하 RAG 실패:", e);
  }
  return "";
}

export async function fetchNoticesContext(cc: string): Promise<string> {
  try {
    const snap = await getDocs(collection(db, "Companies", cc, "Notices"));
    const notices = snap.docs.map(doc => doc.data() as {
      title?: string;
      created_at?: number;
    });
    const recentNotices = notices.sort((a, b) => (b.created_at || 0) - (a.created_at || 0)).slice(0, 3);
    if (recentNotices.length > 0) {
      const details = recentNotices.map((n) => `[공지: ${n.title || '무제'}]`).join(", ");
      return `* [ERP 공지사항] 최신 공지: ${details}\n`;
    }
  } catch (e) {
    console.error("ERP 공지사항 RAG 실패:", e);
  }
  return "";
}

export async function fetchSalesContext(cc: string, hasPermission: (module: string) => boolean): Promise<string> {
  if (!hasPermission("sales")) {
    return "* [권한 거부] 영업/매출 데이터 열람 권한이 없습니다.\n";
  }
  if (!db || !cc) return "";
  try {
    const filterMonth = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7);
    const [yearStr, monthStr] = filterMonth.split("-");
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const nextMonthYear = month === 12 ? year + 1 : year;
    const nextMonthVal = month === 12 ? 1 : month + 1;
    const nextMonthStr = `${nextMonthYear}-${String(nextMonthVal).padStart(2, "0")}`;
    const startOfMonth = new Date(`${filterMonth}-01T00:00:00+09:00`);
    const endOfMonth = new Date(`${nextMonthStr}-01T00:00:00+09:00`);

    const q = query(
      collection(db, "Companies", cc, "SalesOrders"),
      where("created_at", ">=", Timestamp.fromDate(startOfMonth)),
      where("created_at", "<", Timestamp.fromDate(endOfMonth)),
      limit(100)
    );
    const snap = await getScopedDocs(q, { limit: 100 });
    const total = snap.docs.reduce((sum, doc) => {
      const norm = normalizeSalesOrder(doc.data());
      return norm.isEligible ? sum + norm.amount : sum;
    }, 0);
    return `* [ERP 영업/매출] 이번 달 전체 매출액: ${formatCurrency(total)}\n`;
  } catch (e) {
    console.error("ERP 영업 RAG 실패:", e);
  }
  return "";
}

export async function fetchProductionContext(cc: string, hasPermission: (module: string) => boolean): Promise<string> {
  if (!hasPermission("production")) {
    return "* [권한 거부] 생산 관리 데이터 열람 권한이 없습니다.\n";
  }
  try {
    const snap = await getScopedDocs(collection(db, "Companies", cc, "ProductionOrders"));
    const orders = snap.docs.map(doc => doc.data() as { status?: string });
    const active = orders.filter((o) => o.status !== "COMPLETED");
    return `* [ERP 생산 관리] 진행 중인 생산 지시: ${active.length}건\n`;
  } catch (e) {
    console.error("ERP 생산 RAG 실패:", e);
  }
  return "";
}
