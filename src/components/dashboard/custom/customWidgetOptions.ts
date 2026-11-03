import type React from "react";
import {
  Calculator,
  ShoppingBag,
  Package,
  Factory,
  FileCheck,
  ShieldCheck,
  Users,
  Gauge,
  TrendingUp,
} from "lucide-react";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";

export interface WidgetOption {
  key: keyof DashboardWidgetVisibility;
  label: string;
  desc: string;
  icon: React.ElementType;
  color: string;
}

/** Widget toggle list for CustomWidgetConfigModal (labels translated via the given t). */
export function buildWidgetOptions(t: (key: string) => string): WidgetOption[] {
  return [
    {
      key: "finance",
      label: t("스마트 회계 & 자금"),
      desc: t("실시간 누적 매출 및 당기순이익 지표"),
      icon: Calculator,
      color: "text-emerald-500 bg-emerald-50 dark:bg-emerald-900/30",
    },
    {
      key: "sales",
      label: t("스마트 영업 & 구매"),
      desc: t("수주 건수 및 진행 중인 구매 발주 현황"),
      icon: ShoppingBag,
      color: "text-blue-500 bg-blue-50 dark:bg-blue-900/30",
    },
    {
      key: "warehouse",
      label: t("스마트 창고 & 재고 리스트"),
      desc: t("품목별 재고 현황 및 안전재고 실시간 그리드"),
      icon: Package,
      color: "text-amber-500 bg-amber-50 dark:bg-amber-900/30",
    },
    {
      key: "mes",
      label: t("MES 생산 & BOM"),
      desc: t("진행 중인 생산 지시 및 공정 진행률"),
      icon: Factory,
      color: "text-indigo-500 bg-indigo-50 dark:bg-indigo-900/30",
    },
    {
      key: "approval",
      label: t("스마트 결재 라인"),
      desc: t("승인 대기 중인 전자결재 문서 건수"),
      icon: FileCheck,
      color: "text-purple-500 bg-purple-50 dark:bg-purple-900/30",
    },
    {
      key: "qms",
      label: t("스마트 품질관리 (QMS)"),
      desc: t("ISO 검사 합격률 및 활성 부적합(NCR) 건수"),
      icon: ShieldCheck,
      color: "text-teal-500 bg-teal-50 dark:bg-teal-900/30",
    },
    {
      key: "hr",
      label: t("인사 & 노무 컴플라이언스"),
      desc: t("재직 인원수 및 주 52시간 준수 모니터링"),
      icon: Users,
      color: "text-rose-500 bg-rose-50 dark:bg-rose-900/30",
    },
    {
      key: "oee",
      label: t("생산 설비 종합 효율 (OEE)"),
      desc: t("ISO 22400 가동률×성능×양품률 실시간 지표"),
      icon: Gauge,
      color: "text-orange-500 bg-orange-50 dark:bg-orange-900/30",
    },
    {
      key: "cashflow",
      label: t("30/60/90일 현금흐름 시뮬레이터"),
      desc: t("채권/채무 예정일 기반 유동성 예측"),
      icon: TrendingUp,
      color: "text-cyan-500 bg-cyan-50 dark:bg-cyan-900/30",
    },
  ];
}
