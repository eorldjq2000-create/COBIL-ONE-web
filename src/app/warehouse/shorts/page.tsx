"use client"

import React, { Suspense } from "react"
import SnapScrollContainer from "@/components/common/SnapScrollContainer"
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate"
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets"
import { useLanguage } from "@/contexts/LanguageContext";

// Mock Data for Warehouse Items
const mockWarehouseItems = [
  {
    id: "item-wh-001",
    title: "구동 모터 (RM-200X)",
    status: "재고 부족",
    assignee: "김창고",
    date: "2026-07-20",
    progress: 45,
    relations: [
      { id: "r1", name: "관련 작업지시서 #402", detail: "조립 라인 A 대기 중" },
      { id: "r2", name: "BOM 매핑 (하위 자재)", detail: "나사 100개, 베어링 2개" },
      { id: "r3", name: "최근 코멘트", detail: "발주처 배송 지연 안내 받음 (7/18)" },
      { id: "r4", name: "품질 검사서.pdf", detail: "2026년 상반기 정기 검사 합격" }
    ],
    logs: [
      { id: "l1", timestamp: "2026-07-19 10:30", user: "시스템", action: "안전 재고선 붕괴 감지 알림 발송" },
      { id: "l2", timestamp: "2026-07-18 15:20", user: "김창고", action: "출고 처리 (수량: 50)" },
      { id: "l3", timestamp: "2026-07-18 09:00", user: "박관리", action: "재고 실사 완료" }
    ]
  },
  {
    id: "item-wh-002",
    title: "산업용 메인보드 (PCB-A1)",
    status: "정상",
    assignee: "이생산",
    date: "2026-08-10",
    progress: 80,
    relations: [
      { id: "r1", name: "회로도.pdf", detail: "리비전 1.2 적용 완료" },
      { id: "r2", name: "BOM 매핑", detail: "저항, 콘덴서 기본 세트" },
      { id: "r3", name: "코멘트", detail: "샘플 테스트 합격, 본 양산 투입" }
    ],
    logs: [
      { id: "l1", timestamp: "2026-07-19 14:00", user: "이생산", action: "양산 자재 입고 등록" },
      { id: "l2", timestamp: "2026-07-17 11:15", user: "시스템", action: "품질 검사 프로세스 자동 통과" }
    ]
  },
  {
    id: "item-wh-003",
    title: "리튬 배터리 팩 (BAT-5000)",
    status: "검수 대기",
    assignee: "최품질",
    date: "2026-07-22",
    progress: 10,
    relations: [
      { id: "r1", name: "위험물 취급 가이드.pdf", detail: "필수 숙지 사항" },
      { id: "r2", name: "납품처 정보", detail: "LG엔솔 대리점" },
      { id: "r3", name: "보관 위치", detail: "A동 특수 창고 B구역" }
    ],
    logs: [
      { id: "l1", timestamp: "2026-07-19 08:30", user: "최품질", action: "하역 완료, 입고 대기" },
      { id: "l2", timestamp: "2026-07-18 18:00", user: "김창고", action: "입고 예정 알림 수신" }
    ]
  }
]

function ShortsDashboardContent() {
  return (
    <SnapScrollContainer onSnapChange={(id) => console.log("Snapped to:", id)}>
      {mockWarehouseItems.map((item) => (
        <DetailDashboardTemplate key={item.id} id={item.id}>
          {/* Header */}
          <HeaderWidget
            title={item.title}
            status={item.status}
            assignee={item.assignee}
            date={item.date}
          />

          {/* Progress */}
          <ProgressWidget progress={item.progress} />

          {/* Flexible Layout for Relation & AuditLog */}
          <div className="flex flex-col md:flex-row gap-4 flex-1 min-h-0">
            <RelationWidget items={item.relations} />
            <AuditLogWidget logs={item.logs} />
          </div>
        </DetailDashboardTemplate>
      ))}
    </SnapScrollContainer>
  )
}

export default function WarehouseShortsDashboard() {
    const { t } = useLanguage();
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-neutral-50 dark:bg-black">
      {/* Premium Background Effects */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/20 dark:bg-blue-600/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-500/20 dark:bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      <div className="relative z-10 w-full h-full">
        <Suspense fallback={<div className="p-8 text-center text-neutral-500 font-medium">{t('대시보드 로딩 중...')}</div>}>
          <ShortsDashboardContent />
        </Suspense>
      </div>
    </div>
  )
}
