import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { getPlanLimits } from "@/lib/planLimits";

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();

export async function fetchInternalErpContext(
  userQuery: string,
  appUser: any,
  hasPermission: (module: string) => boolean
): Promise<string> {
  const cc = appUser?.company_code;
  if (!cc) return "";

  let internalContext = "";
  const promises: Promise<void>[] = [];

  // 재고 부족 분석
  if (/재고|자재|물품|창고/i.test(userQuery)) {
    promises.push((async () => {
      if (!hasPermission("warehouse")) {
        internalContext += "* [권한 거부] 재고/창고 데이터 열람 권한이 없습니다.\n";
        return;
      }
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Items"));
        const items = snap.docs.map(doc => doc.data());
        const lowStock = items.filter((it: any) => Number(it.quantity || 0) < Number(it.safety_stock || 0));
        if (lowStock.length > 0) {
          const summary = lowStock.slice(0, 3).map((it: any) => `[자재: ${it.item_name}, 현재고: ${it.quantity}개, 안전재고: ${it.safety_stock}개]`).join(", ");
          internalContext += `* [ERP 재고 경고] 안전재고 미만: ${summary}\n`;
        }
      } catch (e) {
        console.error("ERP 재고 RAG 실패:", e);
      }
    })());
  }

  // 스마트 결재 라인 요약
  if (/결재|승인/i.test(userQuery)) {
    promises.push((async () => {
      try {
        const appSnap = await getDocs(collection(db, "Companies", cc, "Approvals"));
        const allApprovals = appSnap.docs.map(d => d.data());
        const myPendingInbox = allApprovals.filter((d: any) => d.status === "PENDING" && d.approver_name === appUser?.user_name);
        const myPendingOutbox = allApprovals.filter((d: any) => d.status === "PENDING" && d.drafter_uid === appUser?.uid);
        const safeInbox = myPendingInbox.filter((d: any) => !/연봉|계약|지출결의/i.test(d.title || ""));
        const inboxDetails = safeInbox.slice(0, 3).map((d: any) => `[제목: ${d.title}, 기안자: ${d.drafter_name}]`).join(", ");
        const outboxDetails = myPendingOutbox.slice(0, 3).map((d: any) => `[제목: ${d.title}, 현재결재자: ${d.approver_name}]`).join(", ");
        
        internalContext += `* [ERP 결재 수신함] 내가 결재할 대기 문서: ${myPendingInbox.length}건 ${inboxDetails ? `(요약: ${inboxDetails})` : ''}\n`;
        internalContext += `* [ERP 결재 발신함] 내가 기안한 진행중 문서: ${myPendingOutbox.length}건 ${outboxDetails ? `(위치: ${outboxDetails})` : ''}\n`;
      } catch (e) {
        console.error("ERP 결재 RAG 실패:", e);
      }
    })());
  }

  // 인사/급여 데이터
  if (/인사|급여|월급|연차|휴가/i.test(userQuery)) {
    promises.push((async () => {
      try {
        const [paySnap, leaveSnap] = await Promise.all([
          getDocs(collection(db, "Companies", cc, "Payrolls")),
          getDocs(collection(db, "Companies", cc, "LeaveRequests"))
        ]);
        const allPayrolls = paySnap.docs.map(d => d.data());
        const allLeaves = leaveSnap.docs.map(d => d.data());
        
        if (!hasPermission("hr")) {
          const myPayrolls = allPayrolls.filter((p: any) => p.employee_uid === appUser?.uid || p.employee_name === appUser?.user_name);
          const myLeaves = allLeaves.filter((l: any) => l.uid === appUser?.uid || l.user_name === appUser?.user_name);
          const myPendingLeaves = myLeaves.filter((l: any) => l.status === "PENDING");
          const recentPay = myPayrolls.sort((a: any, b: any) => (b.month || "").localeCompare(a.month || ""))[0];
          const payInfo = recentPay ? `최근 월급(${recentPay.month}): 기본급 ${formatCurrency(Number(recentPay.base_salary || 0))}` : '정보 없음';
          
          internalContext += `* [인사/급여] 내 급여 요약: ${payInfo}\n`;
          internalContext += `* [인사/연차] 내 휴가 신청 대기 건수: ${myPendingLeaves.length}건\n`;
        } else {
          const pendingLeaves = allLeaves.filter((l: any) => l.status === "PENDING");
          internalContext += `* [HR 관리] 전사 휴가 신청 대기 건수: ${pendingLeaves.length}건\n`;
        }
      } catch (e) {
        console.error("ERP 인사/급여 RAG 실패:", e);
      }
    })());
  }

  // 시스템 설정
  if (/설정|요금|플랜|관리자/i.test(userQuery)) {
    promises.push((async () => {
      const isMaster = appUser?.role === 'master' || appUser?.role === 'admin';
      if (!isMaster) {
        internalContext += "* [권한 거부] 시스템 설정 데이터 열람 권한이 없습니다.\n";
        return;
      }
      try {
        const planLimits = getPlanLimits(appUser);
        const planTypeStr = appUser?.planType || 'FREE';
        internalContext += `* [시스템 설정] 현재 요금제: ${planTypeStr}\n`;
        if (planLimits.maxAiSummariesPerMonth > 0) {
          const maxAi = planLimits.maxAiSummariesPerMonth === Infinity ? '무제한' : `${planLimits.maxAiSummariesPerMonth}회`;
          internalContext += `* [시스템 설정] 매월 AI 요약 한도: ${maxAi}\n`;
        }
      } catch (e) {
        console.error("ERP 설정 RAG 실패:", e);
      }
    })());
  }

  // 월간 지출 요약
  if (/지출|돈|금액|잔액|전표|회계/i.test(userQuery)) {
    promises.push((async () => {
      if (!hasPermission("finance")) {
        internalContext += "* [권한 거부] 회계/지출 데이터 열람 권한이 없습니다.\n";
        return;
      }
      try {
        const filterMonth = new Date().toISOString().slice(0, 7);
        const startDay = `${filterMonth}-01`;
        const endDay = `${filterMonth}-31`;
        const q = query(collection(db, "Companies", cc, "Expenses"), where("date", ">=", startDay), where("date", "<=", endDay));
        const snap = await getDocs(q);
        const expenses = snap.docs.map(d => d.data());
        const fixedTotal = expenses.filter((e: any) => e.category === "FIXED").reduce((sum, e: any) => sum + Number(e.amount || 0), 0);
        const varTotal = expenses.filter((e: any) => e.category === "VARIABLE").reduce((sum, e: any) => sum + Number(e.amount || 0), 0);
        internalContext += `* [ERP 지출 요약] ${Number(filterMonth.split('-')[1])}월 총 지출: ${formatCurrency((fixedTotal + varTotal))} (고정: ${formatCurrency(fixedTotal)}, 변동: ${formatCurrency(varTotal)})\n`;
      } catch (e) {
        console.error("ERP 지출 RAG 실패:", e);
      }
    })());
  }

  // 회의 / 출하 / 공지 / 영업 / 생산
  if (/회의|미팅|일정/i.test(userQuery)) {
    promises.push((async () => {
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Meetings"));
        const allMeetings = snap.docs.map(doc => doc.data());
        const isMaster = appUser?.role === 'master' || appUser?.role === 'admin';
        const visibleMeetings = allMeetings.filter((m: any) => {
          const isPublic = !m.participants || m.participants.length === 0;
          return isPublic || m.created_by === appUser?.uid || m.participants?.includes(appUser?.uid) || isMaster;
        });
        const recent = visibleMeetings.filter((m: any) => m.status === 'ongoing').slice(0, 5);
        if (recent.length > 0) {
          const details = recent.map((m: any) => `[제목: ${m.title}, 생성자: ${m.created_by_name}]`).join(", ");
          internalContext += `* [ERP 회의 일정] 진행중인 회의: ${recent.length}건 (${details})\n`;
        }
      } catch (e) {
        console.error("ERP 회의 RAG 실패:", e);
      }
    })());
  }

  if (/출하|배송|송장|택배/i.test(userQuery)) {
    promises.push((async () => {
      if (!hasPermission("sales") && !hasPermission("warehouse")) {
        internalContext += "* [권한 거부] 영업 및 창고 데이터 열람 권한이 없어 출하 정보를 볼 수 없습니다.\n";
        return;
      }
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Shipments"));
        const shipments = snap.docs.map(doc => doc.data());
        const pending = shipments.filter((s: any) => s.status_history && s.status_history[s.status_history.length - 1]?.status !== "DELIVERED");
        if (pending.length > 0) {
          const details = pending.slice(0, 3).map((s: any) => `[송장: ${s.invoice_no || '미지정'}, 상태: ${s.status_history[s.status_history.length - 1]?.status || 'READY'}]`).join(", ");
          internalContext += `* [ERP 출하배송] 진행 중인 출하 건: ${pending.length}건 (${details})\n`;
        }
      } catch (e) {
        console.error("ERP 출하 RAG 실패:", e);
      }
    })());
  }

  if (/공지|게시/i.test(userQuery)) {
    promises.push((async () => {
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Notices"));
        const notices = snap.docs.map(doc => doc.data());
        const recentNotices = notices.sort((a: any, b: any) => b.created_at - a.created_at).slice(0, 3);
        if (recentNotices.length > 0) {
          const details = recentNotices.map((n: any) => `[공지: ${n.title}]`).join(", ");
          internalContext += `* [ERP 공지사항] 최신 공지: ${details}\n`;
        }
      } catch (e) {
        console.error("ERP 공지사항 RAG 실패:", e);
      }
    })());
  }

  if (/매출|영업|계약|수주/i.test(userQuery)) {
    promises.push((async () => {
      if (!hasPermission("sales")) {
        internalContext += "* [권한 거부] 영업/매출 데이터 열람 권한이 없습니다.\n";
        return;
      }
      try {
        const filterMonth = new Date().toISOString().slice(0, 7);
        const startDay = `${filterMonth}-01`;
        const endDay = `${filterMonth}-31`;
        const q = query(collection(db, "Companies", cc, "Sales"), where("date", ">=", startDay), where("date", "<=", endDay));
        const snap = await getDocs(q);
        const sales = snap.docs.map(doc => doc.data());
        const total = sales.reduce((sum, s: any) => sum + Number(s.amount || 0), 0);
        internalContext += `* [ERP 영업/매출] 이번 달 전체 매출액: ${formatCurrency(total)}\n`;
      } catch (e) {
        console.error("ERP 영업 RAG 실패:", e);
      }
    })());
  }
  
  if (/생산|작업지시|공정/i.test(userQuery)) {
    promises.push((async () => {
      if (!hasPermission("production")) {
        internalContext += "* [권한 거부] 생산 관리 데이터 열람 권한이 없습니다.\n";
        return;
      }
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "ProductionOrders"));
        const orders = snap.docs.map(doc => doc.data());
        const active = orders.filter((o: any) => o.status !== "COMPLETED");
        internalContext += `* [ERP 생산 관리] 진행 중인 생산 지시: ${active.length}건\n`;
      } catch (e) {
        console.error("ERP 생산 RAG 실패:", e);
      }
    })());
  }

  await Promise.all(promises);
  return internalContext;
}
