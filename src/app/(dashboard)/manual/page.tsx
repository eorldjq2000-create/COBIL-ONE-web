"use client"

import { useState } from 'react'
import {
  Package, RefreshCcw, FolderTree, FileCheck, BarChart, ChevronDown, ChevronRight,
  Megaphone, Users, Building2, Calendar as CalendarIcon, CreditCard, Calculator,
  Box, HelpCircle, ChevronUp, BookOpen
} from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

/* ── 데이터 구조: 카테고리 > 항목 > 설명 ── */
const SECTIONS = [
  {
    id: 'basics',
    icon: BookOpen,
    color: 'text-blue-500 bg-blue-50 dark:bg-blue-900/20',
    title: '기본 사용법',
    items: [
      {
        title: '회사 통합 캘린더',
        desc: '우리 회사의 모든 주요 일정을 달력 하나로 관리할 수 있어요.',
        points: [
          '내 캘린더: 나만의 개인 업무 일정이나 메모를 등록·관리합니다. (프리 플랜부터 사용 가능)',
          '통합 캘린더 (베이직 이상): 모든 직원이 등록한 주요 일정을 한눈에 볼 수 있습니다.',
        ]
      },
      {
        title: '대시보드',
        desc: '회사의 재고·매출·알림 현황을 한눈에 확인하는 메인 화면입니다.',
        points: [
          '재고 현황: 전체 창고의 재고 수량을 요약해서 보여줍니다.',
          '매출 요약: 이번 달 주요 매출/매입 지표를 카드 형태로 표시합니다.',
          '알림: 승인 대기 발주, 재고 부족 경고 등 중요 알림이 표시됩니다.',
        ]
      },
      {
        title: '공지사항',
        desc: '시스템 업데이트 및 중요 공지를 확인합니다.',
        points: [
          '시스템 공지 메뉴에서 최신 업데이트 내용을 확인하세요.',
          '회사 내부 공지는 게시판 메뉴를 이용하세요.',
        ]
      },
    ]
  },
  {
    id: 'inventory',
    icon: Package,
    color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-900/20',
    title: '창고 & 재고 관리',
    items: [
      {
        title: '창고(목록) 추가',
        desc: '사이드바 \'창고 목록\' 옆 + 버튼으로 새 창고를 생성합니다.',
        points: [
          '플랜에 따라 생성 가능한 창고 수가 제한됩니다.',
          '창고 이름은 나중에 설정에서 변경할 수 있습니다.',
        ]
      },
      {
        title: '재고 수정 및 입출고',
        desc: '해당 창고에서 품목을 클릭하면 입고/출고 처리를 할 수 있습니다.',
        points: [
          '\'조정\' 기능으로 수량을 직접 변경할 수 있습니다.',
          '입출고 내역은 사이드바 \'입출고 내역\' 메뉴에서 조회합니다.',
        ]
      },
      {
        title: '안전재고 설정',
        desc: '품목 상세 화면에서 \'안전재고\' 항목에 숫자를 입력합니다.',
        points: [
          '재고가 안전재고 이하로 떨어지면 경고 표시가 나타납니다.',
          '대시보드에서도 안전재고 부족 품목을 한눈에 확인할 수 있습니다.',
        ]
      },
      {
        title: '창고 간 재고이동',
        desc: '\'창고 재고이동\' 메뉴에서 출발 창고와 도착 창고, 수량을 선택합니다.',
        points: [
          '프로 플랜 이상에서 사용 가능합니다.',
          '이동 이력은 입출고 내역에서 확인할 수 있습니다.',
        ]
      },
    ]
  },
  {
    id: 'sales',
    icon: CreditCard,
    color: 'text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20',
    title: 'ERP - 영업 & 구매 사이클',
    items: [
      {
        title: '영업/구매 주문 등록',
        desc: '\'영업/구매 주문\' 탭에서 매출(판매)·매입(구매) 주문을 등록합니다.',
        points: [
          '주문 상태: 견적 → 주문확정 → 출하중 → 납품완료 순서로 진행됩니다.',
          '각 행의 \'다음 단계\' 버튼을 클릭하면 상태가 업데이트됩니다.',
        ]
      },
      {
        title: '발주 신청',
        desc: '\'발주 신청함\' 탭에서 재고 품목을 선택하고 수량, 거래처를 입력합니다.',
        points: [
          '\'결재 올리기\'를 클릭하면 담당자 결재 대기 상태가 됩니다.',
          '신청 내역은 \'발주 신청함\'에서 실시간으로 확인할 수 있습니다.',
        ]
      },
      {
        title: '발주 결재',
        desc: '\'발주 결재함\' 탭에 대기 중인 발주가 표시됩니다.',
        points: [
          '승인 버튼 클릭 시 \'확정 발주 관리\'로 이동합니다.',
          '반려 시 신청자에게 반려 상태가 표시됩니다.',
        ]
      },
      {
        title: '거래처 이메일 발주서 발송',
        desc: '\'확정 발주 관리\' 탭에서 거래처별로 그룹화된 발주를 확인합니다.',
        points: [
          '\'이메일 발송\' 버튼 클릭 시 Gmail 창이 열리고 발주서 양식이 클립보드에 복사됩니다.',
          '★ 중요: Gmail 본문에 마우스를 클릭한 후 Ctrl+V (붙여넣기)를 누르면 발주서가 나타납니다!',
        ]
      },
    ]
  },
  {
    id: 'hr',
    icon: Users,
    color: 'text-purple-500 bg-purple-50 dark:bg-purple-900/20',
    title: 'ERP - 인사 & 급여 관리',
    items: [
      {
        title: '출퇴근 기록',
        desc: '\'근태 기록\' 탭 우측 상단의 \'출근 처리\' 버튼을 클릭합니다.',
        points: [
          '퇴근 시에는 같은 버튼이 \'퇴근 처리\'로 바뀝니다.',
          '당일 출퇴근 현황은 탭 상단 배너에서 확인합니다.',
        ]
      },
      {
        title: '급여 명세 등록',
        desc: '\'급여 명세\' 탭에서 \'급여 등록\' 버튼을 클릭합니다.',
        points: [
          '직원명, 귀속 월, 기본급, 상여금, 공제액을 입력하면 실수령액이 자동 계산됩니다.',
          '상태(대기/지급완료)를 관리할 수 있습니다.',
        ]
      },
      {
        title: '휴가 신청 & 승인',
        desc: '\'휴가 관리\' 탭에서 \'휴가 신청\' 버튼으로 신청합니다.',
        points: [
          '연차, 병가, 공가 등 종류를 선택할 수 있습니다.',
          '대표/관리자는 같은 탭에서 승인 또는 반려 처리를 합니다.',
        ]
      },
      {
        title: '직원 권한 설정',
        desc: '\'직원 관리\' 탭에서 각 직원의 역할과 세부 권한을 설정합니다.',
        points: [
          '역할: 대표(master) / 인스탁(staff)으로 구분됩니다.',
          '세부 권한(메뉴별 접근)을 개별로 조정할 수 있습니다.',
        ]
      },
      {
        title: '지점 관리 및 인사이동',
        desc: '\'직원 관리\' 탭에서 회사의 지점을 생성하고 직원들을 지점별로 관리할 수 있습니다.',
        points: [
          '지점 생성: 지점을 추가하면 고유한 지점 식별 코드가 발급되어 신규 가입 시 해당 지점으로 바로 연동됩니다.',
          '인사이동: 직원의 소속 지점을 변경하거나, 지점 간 인사이동(전보)을 처리할 수 있습니다.',
        ]
      },
    ]
  },
  {
    id: 'production',
    icon: Box,
    color: 'text-orange-500 bg-orange-50 dark:bg-orange-900/20',
    title: 'ERP - MES 생산 & 다단계 BOM',
    items: [
      {
        title: 'BOM(자재명세서) 등록',
        desc: '\'BOM 목록\' 탭에서 \'BOM 추가\' 버튼을 클릭합니다.',
        points: [
          '제품명, 제품 코드(선택), 구성 자재(이름/수량/단위)를 입력합니다.',
          '자재는 + 버튼으로 여러 개 추가할 수 있습니다.',
        ]
      },
      {
        title: '생산지시 & 소요량 자동 역산',
        desc: 'BOM을 선택하고 생산 수량을 입력하면 소요량이 자동으로 계산됩니다.',
        points: [
          '예시: BOM에 자재 A가 5kg 필요 → 100개 생산 시 500kg 자동 계산',
          '계산 결과는 모달 내 미리보기로 확인 후 저장할 수 있습니다.',
        ]
      },
      {
        title: '생산 진행 상태 관리',
        desc: '\'생산지시 현황\' 탭에서 각 생산지시의 상태를 변경합니다.',
        points: [
          '계획(PLANNED) → 생산중(IN_PROGRESS) → 완료(COMPLETED) 순서로 진행됩니다.',
          '\'다음 단계\' 버튼을 클릭하여 상태를 업데이트합니다.',
        ]
      },
    ]
  },
  {
    id: 'approval',
    icon: FileCheck,
    color: 'text-cyan-500 bg-cyan-50 dark:bg-cyan-900/20',
    title: 'ERP - 다목적 전자결재',
    items: [
      {
        title: '결재 문서 기안',
        desc: '\'결재 기안\' 버튼을 클릭하여 새 결재 문서를 작성합니다.',
        points: [
          '문서 종류: 지출결의서, 구매품의서, 업무보고서, 휴가신청서, 기안서, 계약승인요청',
          '제목, 결재자명, 금액(선택), 내용을 입력하고 제출합니다.',
        ]
      },
      {
        title: '결재 처리',
        desc: '\'결재 대기함\' 탭에서 자신이 결재자인 문서를 처리합니다.',
        points: [
          '의견을 입력한 후 \'승인\' 또는 \'반려\' 버튼을 클릭합니다.',
          '처리 결과는 기안자의 \'내 결재 문서\' 탭에 바로 반영됩니다.',
        ]
      },
      {
        title: '결재 이력 확인',
        desc: '각 문서 상세 화면 하단에 결재 이력이 시간순으로 표시됩니다.',
        points: [
          '승인/반려 날짜, 결재자명, 의견이 모두 기록됩니다.',
          '결재 이력은 수정되지 않으며 영구적으로 보관됩니다.',
        ]
      },
    ]
  },
  {
    id: 'finance',
    icon: Calculator,
    color: 'text-green-600 bg-green-50 dark:bg-green-900/20',
    title: 'ERP - 스마트 회계 & 자금',
    items: [
      {
        title: '일반전표 입력',
        desc: '\'일반전표 관리\'에서 거래일자, 적요, 차변/대변 계정과목과 금액을 입력합니다.',
        points: [
          '대차평균(차변 합계 = 대변 합계)이 맞아야 저장됩니다.',
          '계정 코드를 선택하면 계정명이 자동으로 입력됩니다.',
        ]
      },
      {
        title: '계정과목 초기화',
        desc: '최초 접속 시 기본 계정과목이 자동으로 세팅됩니다.',
        points: [
          '안내 메시지: 이것은 기본 계정과목 세팅값입니다. 회사 실정에 맞게 수정 및 추가하여 사용해주십시오.',
          '이후에는 등록된 계정과목 목록에서 선택하여 전표를 작성합니다.',
        ]
      },
    ]
  },
  {
    id: 'account',
    icon: Building2,
    color: 'text-gray-500 bg-gray-100 dark:bg-neutral-800',
    title: '계정 & 설정',
    items: [
      {
        title: '직원 초대',
        desc: '대시보드 또는 \'직원 관리\'에서 초대 코드를 확인하고 직원에게 공유합니다.',
        points: [
          '직원은 회원가입 시 초대 코드를 입력하면 자동으로 연결됩니다.',
          '초대 코드는 보안을 위해 재발급이 가능합니다.',
        ]
      },
      {
        title: '플랜 업그레이드',
        desc: '사이드바 \'구독 및 결제\' 메뉴에서 원하는 플랜을 선택합니다.',
        points: [
          '모듈별 개별 구독도 가능합니다.',
          '업그레이드 후 즉시 해당 기능이 활성화됩니다.',
        ]
      },
      {
        title: '비밀번호 변경',
        desc: '\'설정\' 메뉴에서 비밀번호를 변경하거나, 로그인 화면의 \'비밀번호 찾기\'를 이용합니다.',
        points: [
          '이메일 인증을 통해 안전하게 재설정됩니다.',
        ]
      },
    ]
  },
]

export default function ManualPage() {
    const { t } = useLanguage();
  const [openSection, setOpenSection] = useState<string | null>(null)
  const [openItem, setOpenItem] = useState<string | null>(null)

  const toggleSection = (id: string) => {
    setOpenSection(prev => prev === id ? null : id)
    setOpenItem(null)
  }

  const toggleItem = (key: string) => {
    setOpenItem(prev => prev === key ? null : key)
  }

  return (
    <div className="w-full max-w-2xl mx-auto p-6 pb-20 space-y-2">
      <header className="mb-6">
        <h1 className="text-2xl font-black flex items-center gap-3 text-gray-900 dark:text-white">
          <HelpCircle className="w-7 h-7 text-blue-500" /> {t('시스템 도움말')}</h1>
        <p className="text-sm text-gray-400 mt-1">{t('궁금한 항목을 클릭하면 세부 설명이 표시됩니다.')}</p>
      </header>

      {SECTIONS.map(section => {
        const SectionIcon = section.icon
        const isSectionOpen = openSection === section.id

        return (
          <div key={section.id} className="rounded-2xl border border-gray-200 dark:border-neutral-800 overflow-hidden bg-white dark:bg-neutral-900 shadow-sm">
            {/* 카테고리 헤더 */}
            <button
              onClick={() => toggleSection(section.id)}
              className="w-full flex items-center gap-3 px-5 py-4 hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors"
            >
              <span className={`p-2 rounded-lg ${section.color}`}>
                <SectionIcon className="w-4 h-4" />
              </span>
              <span className="flex-1 text-left font-bold text-gray-900 dark:text-white text-sm">
                {section.title}
              </span>
              <span className="text-xs text-gray-400 mr-2">{section.items.length}{t('개 항목')}</span>
              {isSectionOpen
                ? <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" />
                : <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />}
            </button>

            {/* 세부 항목 목록 */}
            {isSectionOpen && (
              <div className="border-t border-gray-100 dark:border-neutral-800 divide-y divide-gray-100 dark:divide-neutral-800">
                {section.items.map((item, idx) => {
                  const itemKey = `${section.id}-${idx}`
                  const isItemOpen = openItem === itemKey

                  return (
                    <div key={itemKey}>
                      {/* 항목 버튼 */}
                      <button
                        onClick={() => toggleItem(itemKey)}
                        className="w-full flex items-center gap-3 px-6 py-3 text-left hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors group"
                      >
                        <ChevronRight
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${isItemOpen ? 'rotate-90 text-blue-500' : 'text-gray-300 group-hover:text-gray-400'}`}
                        />
                        <span className={`text-sm font-medium flex-1 ${isItemOpen ? 'text-blue-600 dark:text-blue-400' : 'text-gray-700 dark:text-gray-300'}`}>
                          {item.title}
                        </span>
                      </button>

                      {/* 항목 설명 */}
                      {isItemOpen && (
                        <div className="px-6 pb-4 pt-1 bg-gray-50/80 dark:bg-neutral-800/40">
                          <p className="text-sm text-gray-600 dark:text-gray-400 mb-3 leading-relaxed">
                            {item.desc}
                          </p>
                          <ul className="space-y-1.5">
                            {item.points.map((point, pi) => (
                              <li key={pi} className="flex items-start gap-2 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                                <span className="mt-1 w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                                {point}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      <div className="mt-6 p-5 bg-blue-50 dark:bg-blue-900/20 rounded-2xl border border-blue-100 dark:border-blue-900/40 text-center">
        <p className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-1">{t('해결이 안 되셨나요?')}</p>
        <p className="text-xs text-blue-600 dark:text-blue-400 mb-3">{t('고객센터로 문의하시면 빠르게 도와드리겠습니다.')}</p>
        <a href="/support" className="inline-block px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg transition-colors">
          {t('고객센터 바로가기')}</a>
      </div>
    </div>
  )
}
