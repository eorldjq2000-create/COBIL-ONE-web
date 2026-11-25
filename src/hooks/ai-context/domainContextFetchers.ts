import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import { getPlanLimits } from "@/lib/planLimits";
import type { AppUser } from "@/contexts/AuthContext";
import { logPiiView } from "@/lib/audit/accessBeacon";
import { getScopedDocs } from "@/lib/branch/clientScope";

const formatCurrency = (val: number | string | null | undefined) => Number(val || 0).toLocaleString();

export async function fetchInventoryContext(cc: string, hasPermission: (module: string) => boolean): Promise<string> {
  if (isLocalInstallMode() || !db) return "";
  if (!hasPermission("warehouse")) {
    return "* [권한 거부] 재고/창고 데이터 열람 권한이 없습니다.\n";
  }
  try {
    const snap = await getDocs(collection(db, "Companies", cc, "Items"));
    const items = snap.docs.map(doc => doc.data() as { item_name?: string; quantity?: number; safety_stock?: number });
    const lowStock = items.filter((it) => Number(it.quantity || 0) < Number(it.safety_stock || 0));
    if (lowStock.length > 0) {
      const summary = lowStock.slice(0, 3).map((it) => `[자재: ${it.item_name || '미지정'}, 현재고: ${it.quantity || 0}개, 안전재고: ${it.safety_stock || 0}개]`).join(", ");
      return `* [ERP 재고 경고] 안전재고 미만: ${summary}\n`;
    }
  } catch (e) {
    console.error("ERP 재고 RAG 실패:", e);
  }
  return "";
}

export async function fetchApprovalsContext(cc: string, appUser: AppUser | null): Promise<string> {
  if (isLocalInstallMode() || !db) return "";
  try {
    const appSnap = await getScopedDocs(collection(db, "Companies", cc, "Approvals"));
    const allApprovals = appSnap.docs.map(d => d.data() as { status?: string; approver_name?: string; drafter_uid?: string; drafter_name?: string; title?: string });
    const myPendingInbox = allApprovals.filter((d) => d.status === "PENDING" && d.approver_name === appUser?.user_name);
    const myPendingOutbox = allApprovals.filter((d) => d.status === "PENDING" && d.drafter_uid === appUser?.uid);
    const safeInbox = myPendingInbox.filter((d) => !/연봉|계약|지출결의/i.test(d.title || ""));
    const inboxDetails = safeInbox.slice(0, 3).map((d) => `[제목: ${d.title || ''}, 기안자: ${d.drafter_name || ''}]`).join(", ");
    const outboxDetails = myPendingOutbox.slice(0, 3).map((d) => `[제목: ${d.title || ''}, 현재결재자: ${d.approver_name || ''}]`).join(", ");
    
    let res = `* [ERP 결재 수신함] 내가 결재할 대기 문서: ${myPendingInbox.length}건 ${inboxDetails ? `(요약: ${inboxDetails})` : ''}\n`;
    res += `* [ERP 결재 발신함] 내가 기안한 진행중 문서: ${myPendingOutbox.length}건 ${outboxDetails ? `(위치: ${outboxDetails})` : ''}\n`;
    return res;
  } catch (e) {
    console.error("ERP 결재 RAG 실패:", e);
    return "";
  }
}

export async function fetchHrContext(cc: string, appUser: AppUser | null, hasPermission: (module: string) => boolean): Promise<string> {
  if (isLocalInstallMode() || !db) return "";
  try {
    const [payRes, leaveRes] = await Promise.allSettled([
      getDocs(collection(db, "Companies", cc, "Payrolls")),
      getDocs(collection(db, "Companies", cc, "LeaveRequests"))
    ]);
    if (payRes.status === "rejected" && leaveRes.status === "rejected") {
      return "";
    }
    const allPayrolls = payRes.status === "fulfilled"
      ? payRes.value.docs.map(d => d.data() as { employee_uid?: string; employee_name?: string; month?: string; base_salary?: number })
      : [];
    const allLeaves = leaveRes.status === "fulfilled"
      ? leaveRes.value.docs.map(d => d.data() as { uid?: string; user_name?: string; status?: string })
      : [];
    const targetUids = Array.from(new Set([...allPayrolls.map(p => p.employee_uid), ...allLeaves.map(l => l.uid)].filter(Boolean) as string[])).slice(0, 50);
    void logPiiView('ai.hr-context', { ids: targetUids });
    
    if (!hasPermission("hr")) {
      const myPayrolls = allPayrolls.filter((p) => p.employee_uid === appUser?.uid || p.employee_name === appUser?.user_name);
      const myLeaves = allLeaves.filter((l) => l.uid === appUser?.uid || l.user_name === appUser?.user_name);
      const myPendingLeaves = myLeaves.filter((l) => l.status === "PENDING");
      const recentPay = myPayrolls.sort((a, b) => (b.month || "").localeCompare(a.month || ""))[0];
      const payInfo = recentPay ? `최근 월급(${recentPay.month}): 기본급 ${formatCurrency(Number(recentPay.base_salary || 0))}` : '정보 없음';
      
      let res = `* [인사/급여] 내 급여 요약: ${payInfo}\n`;
      res += `* [인사/연차] 내 휴가 신청 대기 건수: ${myPendingLeaves.length}건\n`;
      return res;
    } else {
      const pendingLeaves = allLeaves.filter((l) => l.status === "PENDING");
      return `* [HR 관리] 전사 휴가 신청 대기 건수: ${pendingLeaves.length}건\n`;
    }
  } catch (e) {
    console.error("ERP 인사/급여 RAG 실패:", e);
    return "";
  }
}

export async function fetchSettingsContext(appUser: AppUser | null): Promise<string> {
  const isMaster = appUser?.role === 'master' || appUser?.role === 'admin';
  if (!isMaster) {
    return "* [권한 거부] 시스템 설정 데이터 열람 권한이 없습니다.\n";
  }
  try {
    const planLimits = getPlanLimits(appUser);
    const planTypeStr = appUser?.planType || 'FREE';
    let res = `* [시스템 설정] 현재 요금제: ${planTypeStr}\n`;
    if (planLimits.maxAiSummariesPerMonth > 0) {
      const maxAi = planLimits.maxAiSummariesPerMonth === Infinity ? '무제한' : `${planLimits.maxAiSummariesPerMonth}회`;
      res += `* [시스템 설정] 매월 AI 요약 한도: ${maxAi}\n`;
    }
    return res;
  } catch (e) {
    console.error("ERP 설정 RAG 실패:", e);
    return "";
  }
}

export async function fetchFinanceContext(cc: string, hasPermission: (module: string) => boolean): Promise<string> {
  if (!hasPermission("finance")) {
    return "* [권한 거부] 회계/지출 데이터 열람 권한이 없습니다.\n";
  }
  try {
    const filterMonth = new Date().toISOString().slice(0, 7);
    const startDay = `${filterMonth}-01`;
    const endDay = `${filterMonth}-31`;
    const q = query(collection(db, "Companies", cc, "Expenses"), where("date", ">=", startDay), where("date", "<=", endDay));
    const snap = await getDocs(q);
    const expenses = snap.docs.map(d => d.data() as { category?: string; amount?: number });
    const fixedTotal = expenses.filter((e) => e.category === "FIXED").reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const varTotal = expenses.filter((e) => e.category === "VARIABLE").reduce((sum, e) => sum + Number(e.amount || 0), 0);
    return `* [ERP 지출 요약] ${Number(filterMonth.split('-')[1])}월 총 지출: ${formatCurrency((fixedTotal + varTotal))} (고정: ${formatCurrency(fixedTotal)}, 변동: ${formatCurrency(varTotal)})\n`;
  } catch (e) {
    console.error("ERP 지출 RAG 실패:", e);
    return "";
  }
}
