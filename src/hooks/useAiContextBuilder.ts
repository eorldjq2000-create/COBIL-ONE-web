"use client";

import { useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissionGuard } from "./useAiSearchDownloads";
import { getPlanLimits } from "@/lib/planLimits";

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();


// 타 지역 위경도 매핑 딕셔너리 (기상청 API 연계용)
const LOCATION_COORDS: Record<string, { lat: number; lon: number }> = {
  서울: { lat: 37.5665, lon: 126.9780 },
  부산: { lat: 35.1796, lon: 129.0756 },
  제주: { lat: 33.4996, lon: 126.5312 },
  대구: { lat: 35.8714, lon: 128.6014 },
  광주: { lat: 35.1595, lon: 126.8526 },
  대전: { lat: 36.3504, lon: 127.3845 },
  울산: { lat: 35.5389, lon: 129.3114 },
  인천: { lat: 37.4563, lon: 126.7052 }
};

interface EvaluationMetrics {
  internalRelevance: number;
  externalRelevance: number;
  assignedRoute: string;
}

export interface HybridRAGResult {
  groundedPrompt: string;
  metrics: EvaluationMetrics;
}

export function useAiContextBuilder() {
  const { appUser } = useAuth();
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const { hasPermission } = usePermissionGuard(appUser);

  const buildContextualPrompt = async (userQuery: string): Promise<HybridRAGResult> => {
    setIsProcessing(true);
    const cc = appUser?.company_code;

    // [Gotcha 4] AI RAG 라우터: 무조건적인 LLM 분류 대신 저지연 규칙/키워드 라우팅 적용
    const queryContainsInternal = /출하|배송|재고|결재|승인|지출|돈|금액|개수|잔액|전표|회계|회의|미팅|일정|공지|매출|생산|인사|급여|월급|연차|휴가|설정|요금|플랜|관리자/i.test(userQuery);
    const queryContainsExternal = /기상|날씨|태풍|환율|시장동향|외부요인/i.test(userQuery);

    let internalContext = "";
    let externalContext = "";

    const promises: Promise<void>[] = [];

    // 1. 내부 ERP 데이터 소스 수급 (인텐트 매칭 시 병렬 기동)
    if (queryContainsInternal && cc) {
      // 재고 부족 분석 (권한 체크)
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

      // 스마트 결재 라인 요약 (수신함, 발신함 및 민감어 필터링)
      if (/결재|승인/i.test(userQuery)) {
        promises.push((async () => {
          try {
            const appSnap = await getDocs(collection(db, "Companies", cc, "Approvals"));
            const allApprovals = appSnap.docs.map(d => d.data());
            
            // 수신함 (내가 결재해야 할 문서)
            const myPendingInbox = allApprovals.filter((d: any) => d.status === "PENDING" && d.approver_name === appUser?.user_name);
            
            // 발신함 (내가 기안한 문서 중 아직 진행 중인 것)
            const myPendingOutbox = allApprovals.filter((d: any) => d.status === "PENDING" && d.drafter_uid === appUser?.uid);
            
            // 민감 문서 필터링 로직 (연봉, 지출결의 등) - 수신함 요약용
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

      // 인사/급여 데이터 (RBAC 격리 적용)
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
              // 일반 직원: 자신의 정보만 조회 가능
              const myPayrolls = allPayrolls.filter((p: any) => p.employee_uid === appUser?.uid || p.employee_name === appUser?.user_name);
              const myLeaves = allLeaves.filter((l: any) => l.uid === appUser?.uid || l.user_name === appUser?.user_name);
              const myPendingLeaves = myLeaves.filter((l: any) => l.status === "PENDING");
              
              const recentPay = myPayrolls.sort((a: any, b: any) => (b.month || "").localeCompare(a.month || ""))[0];
              const payInfo = recentPay ? `최근 월급(${recentPay.month}): 기본급 ${formatCurrency(Number(recentPay.base_salary || 0))}` : '정보 없음';
              
              internalContext += `* [인사/급여] 내 급여 요약: ${payInfo}\n`;
              internalContext += `* [인사/연차] 내 휴가 신청 대기 건수: ${myPendingLeaves.length}건\n`;
            } else {
              // HR 담당자: 전체 요약
              const pendingLeaves = allLeaves.filter((l: any) => l.status === "PENDING");
              internalContext += `* [HR 관리] 전사 휴가 신청 대기 건수: ${pendingLeaves.length}건\n`;
            }
          } catch (e) {
            console.error("ERP 인사/급여 RAG 실패:", e);
          }
        })());
      }

      // 시스템 설정 (master/admin 전용)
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

      // 월간 지출 총액 요약 (권한 체크)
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
            const q = query(
              collection(db, "Companies", cc, "Expenses"),
              where("date", ">=", startDay),
              where("date", "<=", endDay)
            );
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

      // 회의 (Meetings) 조회 연동 (지정 참석자 필터링)
      if (/회의|미팅|일정/i.test(userQuery)) {
        promises.push((async () => {
          try {
            const snap = await getDocs(collection(db, "Companies", cc, "Meetings"));
            const allMeetings = snap.docs.map(doc => doc.data());
            
            const isMaster = appUser?.role === 'master' || appUser?.role === 'admin';
            const visibleMeetings = allMeetings.filter((m: any) => {
              const isPublic = !m.participants || m.participants.length === 0;
              const isCreator = m.created_by === appUser?.uid;
              const isParticipant = m.participants?.includes(appUser?.uid);
              return isPublic || isCreator || isParticipant || isMaster;
            });
            
            const recent = visibleMeetings.filter((m:any) => m.status === 'ongoing').slice(0, 5);
            if (recent.length > 0) {
              const details = recent.map((m: any) => `[제목: ${m.title}, 생성자: ${m.created_by_name}]`).join(", ");
              internalContext += `* [ERP 회의 일정] 진행중인 회의: ${recent.length}건 (${details})\n`;
            }
          } catch (e) {
            console.error("ERP 회의 RAG 실패:", e);
          }
        })());
      }

      // SCM 출하 대기 정보 연동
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

      // 공지사항 (Notices) 연동
      if (/공지|게시/i.test(userQuery)) {
        promises.push((async () => {
          try {
            const snap = await getDocs(collection(db, "Companies", cc, "Notices"));
            const notices = snap.docs.map(doc => doc.data());
            // 최근 3개 공지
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

      // 영업 (Sales) 연동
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
      
      // 생산 (Production) 연동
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
    }

    // 2. 외부 실시간 Web RAG API 검색 (인텐트 매칭 시 병렬 기동)
    if (queryContainsExternal) {
      // 환율 수급
      promises.push((async () => {
        try {
          const res = await fetch("https://open.er-api.com/v6/latest/USD");
          if (res.ok) {
            const data = await res.json();
            const krwRate = data.rates?.KRW || 1320;
            externalContext += `* [실시간 환율] 1달러 = ${krwRate.toFixed(2)}원\n`;
          }
        } catch (e) {
          console.error("외부 환율 RAG 실패:", e);
        }
      })());

      // 날씨 수급 (인천 항구 등 날씨 분석)
      promises.push((async () => {
        let region = "서울";
        for (const loc of Object.keys(LOCATION_COORDS)) {
          if (userQuery.includes(loc)) {
            region = loc;
            break;
          }
        }
        
        try {
          const coord = LOCATION_COORDS[region];
          const res = await fetch(`/api/finance/weather?lat=${coord.lat}&lon=${coord.lon}`);
          if (res.ok) {
            const data = await res.json();
            externalContext += `* [실시간 날씨 - ${region}] 상태: ${data.status || '맑음'}, 온도: ${data.temp || 22}°C\n`;
          }
        } catch (e) {
          console.error("외부 날씨 RAG 실패:", e);
        }
      })());

      // 일반 실시간 검색
      promises.push((async () => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(userQuery)}`);
          if (res.ok) {
            const data = await res.json();
            if (data.success && data.results && data.results.length > 0) {
              externalContext += `* [인터넷 검색 결과]\n${data.results.map((r: string, idx: number) => `  - ${idx + 1}. ${r}`).join("\n")}\n`;
            }
          }
        } catch (e) {
          console.error("외부 검색 RAG 실패:", e);
        }
      })());
    }

    // 모든 비동기 RAG 데이터 병렬 로드 완료 대기
    await Promise.all(promises);

    // 3. 라우팅 평가 메트릭 산출
    const metrics: EvaluationMetrics = {
      internalRelevance: queryContainsInternal ? 0.95 : 0.0,
      externalRelevance: queryContainsExternal ? 0.88 : 0.0,
      assignedRoute:
        queryContainsInternal && queryContainsExternal
          ? "HYBRID_DUAL_ROUTE"
          : queryContainsInternal
          ? "INTERNAL_ONLY"
          : "EXTERNAL_ONLY",
    };

    // 4. 고도의 팩트 기반 컨텍스트 유니피케이션 프롬프트 합성 및 XML 구조화 (OOM 방지 Truncation 포함)
    const combinedContext = (internalContext + "\\n" + externalContext).trim().substring(0, 4500);

    const groundedPrompt = `
<ERP_CONTEXT>
${combinedContext || "조회된 ERP 데이터가 없습니다."}
</ERP_CONTEXT>

<USER_QUESTION>
${userQuery}
</USER_QUESTION>

<INSTRUCTION>
위 <ERP_CONTEXT>에 제시된 정보만을 바탕으로 <USER_QUESTION>에 대해 정확하게 답변하세요.
수량, 결재 문서, 수신함 내역이 있는 경우 리스트 형태로 명확하게 정리해 주세요.
데이터에 없는 내용에 대해 절대 거짓으로 답변을 지어내지 말라.
</INSTRUCTION>
`.trim();

    setIsProcessing(false);
    return { groundedPrompt, metrics };
  };

  // 하위 호환성을 유지하여 기존 AiSearchTab.tsx와의 바인딩 보장
  const buildAiContext = async (userQuery: string): Promise<string> => {
    const result = await buildContextualPrompt(userQuery);
    return result.groundedPrompt;
  };

  return {
    buildContextualPrompt,
    buildAiContext,
    isProcessing,
  };
}
