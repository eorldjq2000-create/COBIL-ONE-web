"use client"

import { useState } from 'react'
import { BookOpen, Package, RefreshCcw, FolderTree, FileCheck, BarChart, ChevronDown, ChevronUp, Megaphone, Users, Building2, Calendar as CalendarIcon } from 'lucide-react'

const manuals = [
  {
    id: 'calendar',
    title: '회사 통합 캘린더',
    icon: CalendarIcon,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>우리 회사의 모든 주요 일정을 달력 하나로 관리할 수 있는 똑똑한 캘린더 기능이에요.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>내 캘린더:</strong> 나만의 개인적인 업무 일정이나 메모를 등록하고 관리할 수 있습니다. (프리 플랜부터 사용 가능)</li>
          <li><strong>통합 캘린더 (베이직 이상):</strong> 모든 직원이 등록한 주요 일정을 탭 하나로 한눈에 볼 수 있어서, 팀원 간의 일정 공유가 매우 편리해집니다.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'dashboard',
    title: '대시보드 활용하기',
    icon: BarChart,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>대시보드는 로그인하면 제일 먼저 보이는 화면이에요. 지금 우리 창고에 물건이 얼마나 있는지, 최근에 무슨 일이 있었는지 한눈에 보여주는 요약 게시판 같은 곳이랍니다.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>총 재고 자산 규모:</strong> 우리 창고에 있는 모든 물건의 가격을 합쳐서, 총 얼마어치의 물건이 있는지 알려줘요.</li>
          <li><strong>최근 입출고 현황:</strong> 최근 7일 동안 물건이 얼마나 들어왔고(파란색), 얼마나 나갔는지(빨간색) 그림(그래프)으로 쉽게 보여줘요.</li>
          <li><strong>품절 임박 상품:</strong> 다 떨어져 가는 물건들을 미리 알려줘서 빨리 새로 주문할 수 있게 도와줘요.</li>
          <li>🖨️ <strong>프린트 기능:</strong> 화면 위에 있는 인쇄 버튼을 누르면, 이 모든 현황을 종이 한 장에 깔끔하게 인쇄해 볼 수 있어요!</li>
        </ul>
      </div>
    )
  },
  {
    id: 'advanced_analytics',
    title: '고급 통계 대시보드 (프리미엄 전용)',
    icon: BarChart,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>기본 대시보드보다 훨씬 더 똑똑하게 우리 창고 상태를 분석해주는 마법 거울 같은 기능이에요!</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>총 자산 가치:</strong> 우리 회사가 가지고 있는 모든 창고의 물건들이 돈으로 따지면 총 얼마어치인지 정확하게 계산해서 보여줘요.</li>
          <li><strong>창고별 점유율:</strong> 어느 창고에 물건이 제일 많이 쌓여 있는지 예쁜 동그라미 모양 그래프로 보여줘요.</li>
          <li><strong>인기 폭발 물건 Top 5:</strong> 최근 한 달 동안 사람들이 가장 많이 꺼내간(인기 있는) 물건 5개가 뭔지 알려줘요.</li>
          <li><strong>먼지 쌓이는 물건 알림:</strong> 오랫동안 한 번도 안 쓰여서 먼지만 쌓이고 있는 물건들을 찾아내서 "이거 안 쓰면 팔거나 버리세요!" 라고 조언해 준답니다.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'notices',
    title: '공지사항',
    icon: Megaphone,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>회사 사람들에게 중요한 소식을 확성기로 크게 알려주는 사내 게시판이에요.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>사장님이나 관리자가 "내일은 쉬는 날입니다!" 또는 "이번에 새로운 규칙이 생겼어요!" 같은 중요한 글을 쓸 수 있어요.</li>
          <li>글을 쓰면 모든 직원들이 공지사항에 들어와서 그 글을 읽어볼 수 있어서, 중요한 소식을 절대 놓치지 않게 해줘요.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'meetings',
    title: '온라인 회의 (AI 요약)',
    icon: Users,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>우리 회사 사람들끼리만 모여서 비밀 이야기를 나눌 수 있는 전용 대화방이에요!</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>복잡하게 카메라를 켜고 화상 회의를 하는 게 아니라, 카카오톡처럼 편하게 글을 남기고 <strong>이미지(사진)를 올려서</strong> 보여줄 수 있는 똑똑한 게시판 형태랍니다.</li>
          <li><strong>AI 요약 (프리미엄 전용):</strong> 회의가 끝나면 똑똑한 인공지능이 사람들이 무슨 이야기를 나눴는지 제일 중요한 내용만 쏙쏙 뽑아서 짧게 글로 요약해 준답니다. 회의록을 직접 쓸 필요가 없어요!</li>
        </ul>
      </div>
    )
  },
  {
    id: 'inventory',
    title: '창고 및 재고 품목 관리',
    icon: Package,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>물건을 보관할 창고를 여러 개 만들고, 그 안에 어떤 물건들이 있는지 적어두는 가장 중요한 기능이에요.</p>
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200 mt-4">1. 새로운 물건 등록하기 (바코드 스캐너 활용)</h4>
        <p>창고에 들어가서 <strong>'새 품목 추가'</strong> 버튼을 눌러보세요. 마트 계산대처럼 <strong>바코드 스캐너(삑! 하고 찍는 기계)</strong>를 연결해서 물건 바코드를 찍으면, 손으로 일일이 치지 않아도 빠르고 쉽게 물건을 등록할 수 있답니다!</p>
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200 mt-4">2. 엑셀로 한 번에 올리고 받기 (프리미엄 전용)</h4>
        <p>물건이 너무 많을 때는 엑셀 파일로 만들어서 한 번에 슉! 올릴 수 있어요(업로드). 반대로 지금 창고에 있는 물건 목록 전체를 엑셀 파일로 다운로드 받을 수도 있답니다.</p>
        <h4 className="font-bold text-neutral-800 dark:text-neutral-200 mt-4">3. 창고 목록 프린트하기</h4>
        <p>지금 창고에 물건이 얼마나 있는지 바로 종이로 뽑고 싶으신가요? 🖨️ 화면 위에 있는 <strong>인쇄 버튼</strong>을 누르면 목록을 아주 예쁘게 프린트해 준답니다.</p>
      </div>
    )
  },
  {
    id: 'transfer',
    title: '창고 재고이동 (프리미엄 전용)',
    icon: FolderTree,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>A번 창고에 있는 물건을 B번 창고로 옮겨주는 편리한 이삿짐 기능이에요!</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>물건을 빼낼 '출발 창고'와, 물건을 집어넣을 '도착 창고'를 고른 다음 몇 개를 옮길지 적기만 하면 돼요.</li>
          <li>'재고 이동 실행'을 누르면 즉시 출발 창고에서는 물건이 줄어들고, 도착 창고에서는 물건이 늘어나게 됩니다.</li>
          <li>실제로 가지고 있는 물건 갯수보다 더 많이 옮기려고 하면 시스템이 알아서 막아주니까 실수할 걱정이 없어요.</li>
        </ul>
      </div>
    )
  },
  {
    id: 'transaction',
    title: '입출고 내역',
    icon: RefreshCcw,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>물건이 언제 들어오고(입고), 언제 나갔는지(출고) 일기장처럼 꼼꼼하게 다 적어두는 곳이에요.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>누가, 언제, 어떤 창고에서, 무슨 물건을 몇 개 넣고 뺐는지 빠짐없이 기록됩니다.</li>
          <li>나중에 물건 갯수가 안 맞을 때, 이 일기장을 펼쳐서 누가 잘못 적었는지 범인(?)을 찾아낼 수 있는 아주 중요한 수첩이랍니다!</li>
        </ul>
      </div>
    )
  },
  {
    id: 'clients',
    title: '거래처 관리',
    icon: Building2,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>우리 회사랑 같이 일하는 다른 회사들(거래처)의 연락처를 모아두는 똑똑한 주소록이에요.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li>거래처 이름, 담당자 전화번호, 이메일 주소 같은 중요한 정보를 한곳에 안전하게 저장해 둬요.</li>
          <li>이 주소록에 적어둔 정보는 나중에 '발주 관리' 메뉴에서 물건을 주문할 때 요긴하게 쓰인답니다!</li>
        </ul>
      </div>
    )
  },
  {
    id: 'orders',
    title: '발주 및 결재 시스템',
    icon: FileCheck,
    content: (
      <div className="space-y-4 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
        <p>물건이 다 떨어졌을 때, 사장님께 "이 물건 더 사주세요!"라고 허락을 받고 주문하는 기능이에요.</p>
        <ul className="list-disc pl-5 space-y-2">
          <li><strong>발주 신청함:</strong> 직원이 사장님께 필요한 물건과 수량을 적어서 사달라고 신청서(기안)를 내는 곳이에요.</li>
          <li><strong>발주 결재함:</strong> 사장님이 결재(승인)를 완료해서 통과된 신청서들만 싹 모아서 보는 서류함이에요.</li>
          <li><strong>발주 관리:</strong> 허락받은 발주서를 거래처 이메일로 발송하는 곳이에요! 
            <br/><span className="text-blue-600">⭐ <strong>매우 중요:</strong> 버튼을 눌러 이메일 전송 창이 뜨면, 이미 주문서 내용이 복사되어 있어요. 그냥 이메일 본문에 마우스를 클릭하고 키보드의 <strong>`Ctrl + V (붙여넣기)`</strong>를 누르면 글이 마법처럼 뿅 하고 나타난답니다!</span>
          </li>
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
