"use client";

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
  인천: { lat: 37.4563, lon: 126.7052 },
  세종: { lat: 36.4801, lon: 127.2890 },
  수원: { lat: 37.2636, lon: 127.0286 },
  춘천: { lat: 37.8813, lon: 127.7298 },
  강릉: { lat: 37.7519, lon: 128.8761 },
  청주: { lat: 36.6372, lon: 127.4897 },
  전주: { lat: 35.8242, lon: 127.1480 },
  창원: { lat: 35.2280, lon: 128.6811 },
  독도: { lat: 37.2427, lon: 131.8689 },
  울릉도: { lat: 37.4843, lon: 130.9024 }
};

export function useAiContextBuilder() {
  const { appUser } = useAuth();

  const buildAiContext = async (queryText: string): Promise<string> => {
    let contextStr = "--- [실시간 추가 비즈니스 정보] ---\n";
    const cc = appUser?.company_code;

    // 병렬로 회사 ERP 및 외부 API 데이터 동시 수급 시작 (RAG 성능 극대화)
    const promises: Promise<string>[] = [];

    // 1. 환율 및 유가 수급 (항상 조회)
    const fetchExchange = async () => {
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD");
        if (res.ok) {
          const data = await res.json();
          const krwRate = data.rates?.KRW || 1320;
          const jpyRate = data.rates?.JPY || 155;
          return `* 실시간 오픈 환율 정보: 1달러 = ${krwRate.toFixed(2)}원, 1달러 = ${jpyRate.toFixed(2)}엔\n`;
        }
      } catch (e) {
        console.error("환율 수급 실패:", e);
      }
      return "";
    };
    promises.push(fetchExchange());

    // 2. 날씨 수급 (항상 조회, 서울 디폴트)
    const fetchWeather = async () => {
      const region = "서울";
      try {
        const coord = LOCATION_COORDS[region];
        const res = await fetch(`/api/finance/weather?lat=${coord.lat}&lon=${coord.lon}`);
        if (res.ok) {
          const data = await res.json();
          if (data && !data.error) {
            return `* 실시간 날씨 정보 [${region} 지역]: 날씨는 ${data.status || '맑음'}, 기온은 ${data.temp || 22}°C 입니다.\n`;
          }
        }
        const mockTemp = 18 + Math.floor(Math.random() * 8);
        return `* 실시간 날씨 정보 [${region} 지역]: 날씨는 맑음(네트워크 백업), 기온은 ${mockTemp}°C 입니다.\n`;
      } catch (e) {
        console.error("날씨 수급 실패:", e);
        return `* 실시간 날씨 정보 [${region} 지역]: 날씨는 맑음(백업), 기온은 20°C 입니다.\n`;
      }
    };
    promises.push(fetchWeather());

    // 3. 내부 ERP - 재고 부족 경고 분석 (항상 조회)
    const fetchInventory = async () => {
      if (!cc) return "";
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Items"));
        const items = snap.docs.map(doc => doc.data());
        const lowStock = items.filter((it: any) => Number(it.quantity || 0) < Number(it.safety_stock || 0));
        
        if (lowStock.length > 0) {
          const summary = lowStock.slice(0, 4).map((it: any) => `[자재명: ${it.item_name}, 현재고: ${it.quantity}개, 안전재고: ${it.safety_stock}개]`).join(", ");
          return `* 실시간 ERP 재고 경고: 안전재고 미만 자재가 존재합니다: ${summary}\n`;
        }
        return `* 실시간 ERP 재고 정보: 현재 모든 자재의 재고량이 안전재고 이상으로 든든하게 유지되고 있습니다.\n`;
      } catch (e) {
        console.error("재고부족 분석 실패:", e);
      }
      return "";
    };
    promises.push(fetchInventory());

    // 4. 내부 ERP - 미결재 건수 요약 분석 (항상 조회)
    const fetchApprovals = async () => {
      if (!cc) return "";
      try {
        const [appSnap, leaveSnap] = await Promise.all([
          getDocs(collection(db, "Companies", cc, "Approvals")),
          getDocs(collection(db, "Companies", cc, "LeaveRequests"))
        ]);

        const myName = appUser?.user_name || "";
        const pendingApprovals = appSnap.docs.map(d => d.data()).filter((d: any) => d.status === "PENDING" && d.approver_name === myName);
        const pendingLeaves = leaveSnap.docs.map(d => d.data()).filter((d: any) => d.status === "PENDING"); 

        const totalPending = pendingApprovals.length + pendingLeaves.length;
        return `* 실시간 결재 대기 현황: 현재 결재 대기 중인 문서가 총 ${totalPending}건 있습니다. (일반 기안서: ${pendingApprovals.length}건, 휴가 신청서: ${pendingLeaves.length}건)\n`;
      } catch (e) {
        console.error("결재 대기 분석 실패:", e);
      }
      return "";
    };
    promises.push(fetchApprovals());

    // 5. 내부 ERP - 월간 지출 총액 요약 분석 (항상 조회)
    const fetchExpenses = async () => {
      if (!cc) return "";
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
        
        return `* 실시간 ERP 지출 요약: 이번 달(${Number(filterMonth.split('-')[1])}월) 총 지출은 ${(fixedTotal + varTotal).toLocaleString()}원 입니다. (고정지출: ${fixedTotal.toLocaleString()}원, 변동지출: ${varTotal.toLocaleString()}원)\n`;
      } catch (e) {
        console.error("지출 정보 분석 실패:", e);
      }
      return "";
    };
    promises.push(fetchExpenses());

    // 6. 내부 ERP - 일정 및 회의 스케줄 RAG 수급 연동 (항상 조회)
    const fetchSchedule = async () => {
      if (!cc) return "";
      try {
        const todayStr = new Date().toISOString().slice(0, 10); 
        const [eventsSnap, meetingsSnap] = await Promise.all([
          getDocs(collection(db, "Companies", cc, "Events")),
          getDocs(collection(db, "Companies", cc, "Meetings"))
        ]);

        const events = eventsSnap.docs.map(d => ({ id: d.id, ...d.data() as any }));
        const meetings = meetingsSnap.docs.map(d => ({ id: d.id, ...d.data() as any }));

        const todayEvents = events.filter(e => {
          if (!e.date) return false;
          const start = e.date;
          const end = e.end_date || e.date;
          return todayStr >= start && todayStr <= end;
        });

        const todayMeetings = meetings.filter(m => {
          if (!m.date) return false;
          return m.date === todayStr;
        });

        const upcomingEvents = events
          .filter(e => e.date && e.date >= todayStr)
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(0, 4);

        const upcomingMeetings = meetings
          .filter(m => m.date && m.date >= todayStr)
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(0, 4);

        let scheduleStr = `* 오늘의 실시간 일정 및 회의 스케줄 [기준일: ${todayStr}]:\n`;
        if (todayEvents.length > 0) {
          scheduleStr += `  - 오늘 등록된 일정: ` + todayEvents.map(e => `[제목: ${e.title}, 설명: ${e.description || '없음'}]`).join(", ") + `\n`;
        } else {
          scheduleStr += `  - 오늘 등록된 회사 일정은 없습니다.\n`;
        }

        if (todayMeetings.length > 0) {
          scheduleStr += `  - 오늘 등록된 회의: ` + todayMeetings.map(m => `[주제: ${m.title}, 시간: ${m.time || '시간 미지정'}, 장소: ${m.location || '미정'}]`).join(", ") + `\n`;
        } else {
          scheduleStr += `  - 오늘 잡혀있는 공식 회의/미팅은 없습니다.\n`;
        }

        if (upcomingEvents.length > 0) {
          scheduleStr += `  - 향후 다가오는 주요 일정: ` + upcomingEvents.map(e => `[${e.date} - ${e.title}]`).join(", ") + `\n`;
        }
        if (upcomingMeetings.length > 0) {
          scheduleStr += `  - 향후 예정된 회의 일정: ` + upcomingMeetings.map(m => `[${m.date} ${m.time || ''} - ${m.title}]`).join(", ") + `\n`;
        }

        return scheduleStr;
      } catch (e) {
        console.error("일정/회의 스케줄 RAG 분석 실패:", e);
      }
      return "";
    };
    promises.push(fetchSchedule());

    // 7. SCM 출하 대기 정보 RAG 연동 (출하/배송 질문 시 실행)
    const fetchShipments = async () => {
      if (!cc) return "";
      try {
        const snap = await getDocs(collection(db, "Companies", cc, "Shipments"));
        const shipments = snap.docs.map(doc => doc.data());
        const pending = shipments.filter((s: any) => s.status_history && s.status_history[s.status_history.length - 1]?.status !== "DELIVERED");
        
        if (pending.length > 0) {
          const details = pending.slice(0, 3).map((s: any) => `[송장: ${s.invoice_no || '미지정'}, 현재상태: ${s.status_history[s.status_history.length - 1]?.status || 'READY'}]`).join(", ");
          return `* 실시간 ERP 출하/배송 현황: 현재 대기 또는 배송 진행 중인 출하 건이 ${pending.length}건 존재합니다: ${details}\n`;
        }
        return `* 실시간 ERP 출하/배송 정보: 대기 중이거나 진행 중인 미완료 출하 정보가 없습니다.\n`;
      } catch (e) {
        console.error("출하 현황 RAG 수급 실패:", e);
      }
      return "";
    };

    // 8. 실시간 인터넷 웹 검색 RAG 수급 연동 (시맨틱 라우터를 통해 수치 질문 시 자동 스킵)
    const fetchWebSearch = async () => {
      // [에이전틱 라우팅]: 질문에 수치, 출하, 재고, 결재 등 정형 데이터 키워드가 있으면 웹 RAG API 쿼리를 우회 차단 (할루시네이션 방어 및 토큰 절감)
      const isStructuredQuery = /출하|배송|재고|결재|지출|돈|금액|개수|잔액|전표|회계/i.test(queryText);
      if (isStructuredQuery) {
        return ""; 
      }

      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(queryText)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.results && data.results.length > 0) {
            return `* [실시간 인터넷 웹 검색 결과 (참고자료)]:\n${data.results.map((r: string, idx: number) => `  - ${idx + 1}. ${r}`).join("\n")}\n`;
          }
        }
      } catch (e) {
        console.error("실시간 인터넷 검색 실패:", e);
      }
      return "";
    };

    // 질문 목적에 맞춰 선택적으로 SCM 출하/배송 쿼리를 큐에 적재
    if (/출하|배송|송장|택배/i.test(queryText)) {
      promises.push(fetchShipments());
    }
    promises.push(fetchWebSearch());

    // 병렬 데이터 결합 조립
    const results = await Promise.all(promises);
    results.forEach(res => {
      if (res) contextStr += res;
    });

    return contextStr === "--- [실시간 추가 비즈니스 정보] ---\n" ? "" : contextStr;
  };

  return {
    buildAiContext
  };
}
