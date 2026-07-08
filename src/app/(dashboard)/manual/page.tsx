"use client"

import { useState } from 'react'
import { BookOpen, Package, RefreshCcw, FolderTree, FileCheck, BarChart, ChevronDown, ChevronUp } from 'lucide-react'

const manuals = [
  {
    id: 'dashboard',
    title: '대시보드 활용하기',
    icon: BarChart,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400">
        <p>대시보드는 COBIL-ONE 시스템에 로그인했을 때 가장 먼저 보이는 화면으로, 현재 재고 상황과 최근 변경 사항을 한눈에 파악할 수 있는 요약 공간입니다.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>총 재고 자산 규모:</strong> 등록된 모든 재고의 단가와 수량을 합산하여 대략적인 자산 규모를 시각화합니다.</li>
          <li><strong>최근 입출고 현황:</strong> 최근 7일 내의 입고(파란색) 및 출고(빨간색) 트렌드를 그래프로 확인합니다.</li>
          <li><strong>품절 임박 상품:</strong> 재고가 안전재고 수량 밑으로 떨어진 항목들을 경고창으로 보여주어 빠른 발주를 돕습니다.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'inventory',
    title: '창고 및 재고 품목 관리',
    icon: Package,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400">
        <p>창고(지점)를 무제한(프리미엄 요금제)으로 생성하고 각각의 공간에 상품 재고를 등록하여 관리하는 핵심 기능입니다.</p>
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200 mt-4">1. 창고(폴더) 생성 및 관리</h4>
        <p>사이드바의 '창고 목록' 메뉴 옆에 있는 '+' 버튼을 눌러 새로운 지점이나 물리적 창고 공간을 추가할 수 있습니다.</p>
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200 mt-4">2. 품목 등록</h4>
        <p>해당 창고에 들어간 후 '새 품목 추가' 버튼을 눌러 바코드, 제품명, 단가, 현재 수량 등을 입력합니다. 엑셀 일괄 업로드 기능(프리미엄 한정)을 통해 기존 데이터를 한 번에 가져올 수도 있습니다.</p>
      </div>
    )
  },
  {
    id: 'transaction',
    title: '입출고 내역 (바코드 스캐너 활용)',
    icon: RefreshCcw,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400">
        <p>제품의 입고 및 출고 트랜잭션을 기록하고 모든 이력을 추적하는 기능입니다.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>바코드 스캐너 연동:</strong> 스마트폰 카메라 또는 USB 바코드 스캐너를 통해 제품을 빠르게 인식하고 입출고 처리가 가능합니다.</li>
          <li><strong>이력 추적:</strong> 누가, 언제, 어떤 사유로 몇 개의 재고를 움직였는지 '입출고 내역' 메뉴에서 영구적으로 조회 가능합니다. 실수가 발생했다면 즉시 롤백(취소) 처리도 가능합니다.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'orders',
    title: '발주 및 결재 시스템',
    icon: FileCheck,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400">
        <p>재고가 부족해진 상품을 거래처에 주문(발주)하기 위한 내부 결재 및 발주서 생성 기능입니다.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>발주 신청함:</strong> 사원/매니저가 특정 상품의 발주를 신청(기안)합니다.</li>
          <li><strong>발주 결재함:</strong> 관리자(대표)가 신청된 발주 내역을 검토하고 '승인' 또는 '반려'합니다.</li>
          <li>승인된 발주는 자동으로 PDF 발주서로 변환되며 거래처 이메일로 즉시 발송 가능합니다.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'transfer',
    title: '다중 지점 간 재고 이동 (프리미엄 전용)',
    icon: FolderTree,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400">
        <p>A지점(창고)의 재고를 B지점으로 이동시키는 사내 물류 이동 시스템입니다.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>출발 창고와 도착 창고를 선택한 후 이동시킬 상품과 수량을 지정합니다.</li>
          <li>이동 실행 시 즉각적으로 출발 창고에서는 재고가 감소(출고)하고, 도착 창고에서는 재고가 증가(입고)합니다.</li>
          <li>이 모든 과정은 엄격한 DB 트랜잭션을 거쳐 데이터 무결성을 보장하며, 재고 부족 시 이동이 원천 차단됩니다.</li>
        </ul>
      </div>
    )
  }
]

export default function ManualPage() {
  const [openItems, setOpenItems] = useState<string[]>(['dashboard'])

  const toggleItem = (id: string) => {
    setOpenItems(prev => 
      prev.includes(id) 
        ? prev.filter(item => item !== id)
        : [...prev, id]
    )
  }

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-8 animate-in fade-in duration-500">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-3">
          <BookOpen className="w-8 h-8 text-blue-500" />
          시스템 도움말 (매뉴얼)
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-2">
          COBIL-ONE 재고 관리 시스템의 핵심 기능과 사용 방법을 상세히 안내해 드립니다.
        </p>
      </div>

      <div className="space-y-4">
        {manuals.map((manual) => {
          const isOpen = openItems.includes(manual.id)
          const Icon = manual.icon
          return (
            <div 
              key={manual.id} 
              className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden transition-all duration-200 shadow-sm"
            >
              <button
                onClick={() => toggleItem(manual.id)}
                className="w-full px-6 py-5 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="p-2.5 bg-white dark:bg-neutral-800 rounded-xl shadow-sm border border-neutral-100 dark:border-neutral-700">
                    <Icon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <h3 className="font-bold text-lg text-neutral-900 dark:text-white text-left">
                    {manual.title}
                  </h3>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-5 h-5 text-neutral-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-neutral-400 shrink-0" />
                )}
              </button>
              
              <div 
                className={`transition-all duration-300 ease-in-out ${
                  isOpen ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'
                } overflow-hidden`}
              >
                <div className="p-6 bg-white dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800">
                  {manual.content}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      
      <div className="mt-8 p-6 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-900 text-center">
        <h4 className="font-bold text-blue-900 dark:text-blue-300 mb-2">추가 지원이 필요하신가요?</h4>
        <p className="text-sm text-blue-700 dark:text-blue-400">
          좌측 사이드바의 '고객센터' 메뉴를 통해 기술 지원 문의를 남겨주시면, 담당자가 확인 후 신속하게 답변해 드립니다.
        </p>
      </div>
    </div>
  )
}
