import React from "react";
import { BookOpen, Package, ShieldCheck, Factory, Calculator, ShoppingBag, Users, FileCheck } from "lucide-react";

export type ManualModuleKey = "dashboard" | "warehouse" | "qms" | "production" | "finance" | "sales" | "hr" | "approval";

export interface ManualContentItem {
  id: string;
  title: string;
  badge?: string;
  summary: string;
  details: string[];
  tips?: string[];
}

export function getModuleTabs(t: (k: string) => string): {
  key: ManualModuleKey;
  label: string;
  icon: React.ElementType;
  color: string;
}[] {
  return [
    { key: "dashboard", label: t("커스텀 대시보드"), icon: BookOpen, color: "text-indigo-500" },
    { key: "warehouse", label: t("물류 & 재고"), icon: Package, color: "text-blue-500" },
    { key: "qms", label: t("스마트 품질 (QMS)"), icon: ShieldCheck, color: "text-teal-500" },
    { key: "production", label: t("생산 & OEE"), icon: Factory, color: "text-orange-500" },
    { key: "finance", label: t("회계 & 현금흐름"), icon: Calculator, color: "text-emerald-500" },
    { key: "sales", label: t("영업 & 수주"), icon: ShoppingBag, color: "text-sky-500" },
    { key: "hr", label: t("인사 & 노무"), icon: Users, color: "text-rose-500" },
    { key: "approval", label: t("전자결재"), icon: FileCheck, color: "text-purple-500" },
  ];
}

export function getManualData(t: (k: string) => string): Record<ManualModuleKey, ManualContentItem[]> {
  return {
    dashboard: [
      {
        id: "dash-1",
        title: t("커스텀 대시보드 위젯 자유 구성"),
        badge: t("핵심 기능"),
        summary: t("기업 환경에 맞게 원하는 핵심 모듈(회계, 영업, 품질, 생산, 인사 등)을 켜고 끌 수 있습니다."),
        details: [
          t("상단의 [위젯 구성 편집] 버튼을 클릭합니다."),
          t("표시할 모듈 스위치를 켜고 [위젯 구성 저장]을 누르면 Firestore에 영구 저장됩니다."),
          t("각 위젯 카드를 클릭하면 해당 세부 관리 화면으로 즉시 이동합니다."),
        ],
        tips: [t("자주 보지 않는 모듈은 비활성화하면 대시보드 로딩 속도가 더욱 빨라집니다.")],
      },
      {
        id: "dash-2",
        title: t("실시간 알람 및 Mascots AI 비서"),
        summary: t("재고 부족, 미결재 문서, 긴급 지연 알람을 실시간으로 감지하고 AI가 해결 방안을 제시합니다."),
        details: [
          t("상단 마스코트를 클릭하거나 드래그하여 화면 원하는 위치에 배치할 수 있습니다."),
          t("검색창에 자연어(예: '탄소강 재고 얼마 남아있어?')를 입력하면 즉시 분석합니다."),
        ],
      },
    ],
    warehouse: [
      {
        id: "wh-1",
        title: t("ABC-XYZ 재고 분류 & 안전재고/재발주점(ROP) 자동화"),
        badge: "물류 최적화",
        summary: t("출고 가치(ABC)와 수요 변동성(XYZ) 9분면 매트릭스를 자동 분류하여 최적의 안전재고량을 산출합니다."),
        details: [
          t("서비스 수준 95% 신뢰도 기준 품목별 재발주점(ROP)을 자동 계산하여 품절을 방지합니다."),
          t("안전재고 미달 품목은 대시보드 및 알람 센터에 긴급 발주 권고로 표출됩니다."),
        ],
        tips: [t("월간 출고 추이에 따라 ABC 등급이 주기적으로 갱신됩니다.")],
      },
      {
        id: "wh-2",
        title: t("모바일 바코드 스캔 & 창고 간 재고 이동"),
        badge: "모바일 PWA",
        summary: t("스마트폰 카메라로 QR/바코드를 스캔하여 입출고를 신속 처리하고 지점 간 재고를 안전하게 이관합니다."),
        details: [
          t("현장에서 바코드 스캔 모달을 열고 자재 바코드를 스캔합니다."),
          t("이동 대상 지점과 수량을 입력하면 즉시 이동이 확정되고 이동 기록이 남습니다."),
        ],
      },
    ],
    qms: [
      {
        id: "qms-1",
        title: t("ISO 2859-1 AQL 샘플링 수입/공정/출하 검사"),
        badge: "ISO 9001",
        summary: t("수입 자재 및 완제품 출하 시 국제 표준 샘플링 방식에 따라 합격/불합격을 원터치 판정합니다."),
        details: [
          t("카메라 바코드 스캐너를 켜고 자재/LOT 바코드를 스캔합니다."),
          t("검사 수량(Sample Size) 및 불량 수(Defects)를 입력하면 AQL 기준 자동 합격(PASS) / 불합격(FAIL) 판정이 내려집니다."),
          t("합격 시 즉시 시험 성적서(CoA) 자동 발행이 가능합니다."),
        ],
        tips: [t("불합격 판정 시 시스템이 부적합품 보고서(NCR)를 자동으로 생성합니다.")],
      },
      {
        id: "qms-2",
        title: t("부적합(NCR) 4대 처분 & 50개 초과 전자결재 자동 기안"),
        badge: "D-04 규격",
        summary: t("부적합품 발생 시 반품, 폐기, 재작업, 특채 4대 처분을 진행하며 50개 초과 시 자동으로 대표이사 결재선에 상정됩니다."),
        details: [
          t("NCR 상세에서 처분 유형(반품/폐기/재작업/특채) 및 처분 수량을 입력합니다."),
          t("처분 수량이 50개를 초과하면 [전자결재 자동 상정] 트리거가 발동하여 임원 승인 후 처리됩니다."),
        ],
      },
      {
        id: "qms-3",
        title: t("LOT 보류 격리 (Quality Hold)"),
        badge: "무결성 가드",
        summary: t("품질 이상이 감지된 LOT는 원터치로 격리 보류하여 출하 및 생산 투입을 전면 차단합니다."),
        details: [
          t("보류 격리된 LOT는 재고 수불 및 포장 공정에서 스캔 시 '격리된 재고' 경고와 함께 차단됩니다."),
        ],
      },
    ],
    production: [
      {
        id: "prod-1",
        title: t("ISO 22400 설비 종합 효율 (OEE) 관리"),
        badge: "World Class",
        summary: t("시간가동률 × 성능가동률 × 양품률을 실시간 연산하여 85% 이상 고효율 가동을 유지합니다."),
        details: [
          t("계획 가동시간, 비가동 정지시간, 택트타임, 양품 수를 입력하여 설비 효율을 측정합니다."),
          t("OEE 85% 이상 시 글로벌 최고 등급(World Class) 뱃지가 부여됩니다."),
        ],
      },
      {
        id: "prod-2",
        title: t("실시간 공정 스케줄러 (Gantt Schedule)"),
        badge: t("간트 차트"),
        summary: t("공정별 착수 일자(D+Day), 소요 기간, 담당자 및 실시간 작업 진행률을 타임라인으로 조율합니다."),
        details: [
          t("공정 바를 클릭하면 상세 공정 코드와 담당자를 확인할 수 있습니다."),
          t("지연 공정 발생 시 붉은색 경고 바로 표시되어 납기 지연을 사전에 방지합니다."),
        ],
      },
    ],
    finance: [
      {
        id: "fin-1",
        title: t("30/60/90일 현금흐름(Cash Flow) 유동성 예측"),
        badge: "AI 유동성",
        summary: t("매출채권(AR) 수금 예정일과 매입채무(AP) 지급 예정일을 대조하여 향후 3개월간의 일자별 잉여 자금을 시뮬레이션합니다."),
        details: [
          t("일시적 현금 부족(Shortage) 일자가 감지되면 사전 자금 조달 경고 알람이 발생합니다."),
          t("예상 잉여 자금을 기반으로 추가 원자재 선구매 또는 설비 투자 계획을 수립할 수 있습니다."),
        ],
      },
    ],
    sales: [
      {
        id: "sal-1",
        title: t("견적 ➔ 수주 원터치 자동 전환 & BOM 마진율 분석"),
        badge: "영업 자동화",
        summary: t("고객 승인된 견적서를 버튼 하나로 수주 주문으로 전환하며, 다단계 BOM 원가 대비 예상 마진율을 즉시 분석합니다."),
        details: [
          t("고객사 신용한도(Credit Limit)를 실시간 체크하여 미수금 한도 초과 시 안전하게 거래를 보호합니다."),
        ],
      },
    ],
    hr: [
      {
        id: "hr-1",
        title: t("근로기준법 주 52시간 가드 & 법정 퇴직금/연차수당 정산"),
        badge: "노무 컴플라이언스",
        summary: t("주 52시간 연장근로 한도를 실시간 모니터링하고 48시간 초과 시 사전 경고를 발송합니다."),
        details: [
          t("퇴직일자 및 직전 3개월 임금을 기반으로 근로기준법 제34조 법정 퇴직금을 원터치 산출합니다."),
        ],
      },
    ],
    approval: [
      {
        id: "apv-1",
        title: t("터치 전자서명 날인 & 부재자 대결(Proxy) 위임"),
        badge: "전자서명",
        summary: t("모바일 스마트폰 또는 PC에서 디지털 서명을 날인하여 승인하며, 출장 시 대리 결재자에게 권한을 안전하게 위임합니다."),
        details: [
          t("결재 승인 모달에서 [전자서명 날인] 캔버스에 서명 후 원터치 승인합니다."),
          t("출장/휴가 시 기간을 지정하여 대리 결재자를 지정하면 해당 기간 후 자동으로 위임이 만료됩니다."),
        ],
      },
    ],
  };
}
