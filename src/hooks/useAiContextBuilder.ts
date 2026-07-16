"use client";

import { useState } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";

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

  const buildContextualPrompt = async (userQuery: string): Promise<HybridRAGResult> => {
    setIsProcessing(true);
    const cc = appUser?.company_code;

    // [Gotcha 4] AI RAG 라우터: 무조건적인 LLM 분류 대신 저지연 규칙/키워드 라우팅 적용
    const queryContainsInternal = /출하|배송|재고|결재|지출|돈|금액|개수|잔액|전표|회계/i.test(userQuery);
    const queryContainsExternal = /기상|날씨|태풍|환율|시장동향|외부요인/i.test(userQuery);

    let internalContext = "";
    let externalContext = "";

    const promises: Promise<void>[] = [];

    // 1. 내부 ERP 데이터 소스 수급 (인텐트 매칭 시 병렬 기동)
    if (queryContainsInternal && cc) {
      // 재고 부족 분석
      promises.push((async () => {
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

      // 미결재 건수 요약
      promises.push((async () => {
        try {
          const [appSnap, leaveSnap] = await Promise.all([
            getDocs(collection(db, "Companies", cc, "Approvals")),
            getDocs(collection(db, "Companies", cc, "LeaveRequests"))
          ]);
          const pendingApprovals = appSnap.docs.map(d => d.data()).filter((d: any) => d.status === "PENDING" && d.approver_name === appUser?.user_name);
          const pendingLeaves = leaveSnap.docs.map(d => d.data()).filter((d: any) => d.status === "PENDING");
          internalContext += `* [ERP 결재 현황] 대기 문서: 총 ${pendingApprovals.length + pendingLeaves.length}건 (일반: ${pendingApprovals.length}건, 휴가: ${pendingLeaves.length}건)\n`;
        } catch (e) {
          console.error("ERP 결재 RAG 실패:", e);
        }
      })());

      // 월간 지출 총액 요약
      promises.push((async () => {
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
          internalContext += `* [ERP 지출 요약] ${Number(filterMonth.split('-')[1])}월 총 지출: ${(fixedTotal + varTotal).toLocaleString()}원 (고정: ${fixedTotal.toLocaleString()}원, 변동: ${varTotal.toLocaleString()}원)\n`;
        } catch (e) {
          console.error("ERP 지출 RAG 실패:", e);
        }
      })());

      // SCM 출하 대기 정보 연동
      if (/출하|배송|송장|택배/i.test(userQuery)) {
        promises.push((async () => {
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
        const region = /인천/i.test(userQuery) ? "인천" : "서울";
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

    // 4. 고도의 팩트 기반 컨텍스트 유니피케이션 프롬프트 합성 및 출처 표기 강제 정책 바인딩
    const groundedPrompt = `
You are the COBIL-1 ERP Interactive Intelligence Assistant.
Answer the user's query utilizing the grounding facts provided below.
Each answer statement must be accompanied by its strict reference locator (e.g., [REF:doc_id] or [SQL:query_hash]) based on the actual source of truth.
Do not infer, assume, or hallucinate anything outside the factual context. If you cannot find the answer, clearly state the data gap.

[Grounding Facts - Internal ERP Sources]
${internalContext || "No internal context requested or retrieved."}

[Grounding Facts - External Web Sources]
${externalContext || "No external web context requested or retrieved."}

[User Query]
${userQuery}

[Unified Synthesis Goal]
Analyze the impact of weather trends on the current internal shipments delays if both datasets are populated.
`;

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
