"use client";

import React, { useState, useEffect, useRef } from 'react';
import { Layers, Cpu, Truck, Globe, LineChart, RefreshCcw, Calendar, RotateCcw, FileSignature, Users, Network, Lock, BookOpen, Bot, FileSpreadsheet, Mic, LayoutDashboard, Headset } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

export default function CinematicLanding() {
    const { t } = useLanguage();
  const [step, setStep] = useState<number>(0); // 0: 도시 비디오, 1: 사무실 비디오, 2: 모니터 HUD
  const [isAnimating, setIsAnimating] = useState<boolean>(false);

  const innerScrollRef = useRef<HTMLDivElement>(null);
  const accumulator = useRef<number>(0);

  // 터치 스와이프 감지 변수
  const touchStartY = useRef<number>(0);

  // 스냅 스크롤 제어 & 터치 이벤트 추가
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (window.innerWidth < 768) return; // 모바일에서는 스냅 휠 차단하여 모바일 터치 스크롤 자유 보장
      if (isAnimating) return;

      if (step === 2 && innerScrollRef.current) {
        const el = innerScrollRef.current;
        const isAtBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
        const isAtTop = el.scrollTop <= 2;

        if ((!isAtBottom && e.deltaY > 0) || (!isAtTop && e.deltaY < 0)) {
          accumulator.current = 0;
          el.scrollTop += e.deltaY;
          e.preventDefault();
          return;
        }
      }

      e.preventDefault();
      accumulator.current += e.deltaY;

      if (Math.abs(accumulator.current) >= 120) {
        setIsAnimating(true);

        if (accumulator.current > 0) {
          if (step === 0) setStep(1);
          else if (step === 1) setStep(2);
          else if (step === 2) setStep(3);
        } else {
          if (step === 3) setStep(2);
          else if (step === 2) setStep(1);
          else if (step === 1) setStep(0);
        }

        accumulator.current = 0;
        setTimeout(() => setIsAnimating(false), 900);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      touchStartY.current = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (window.innerWidth >= 768) return;
      const touchEndY = e.changedTouches[0].clientY;
      const deltaY = touchStartY.current - touchEndY;

      if (Math.abs(deltaY) > 50) {
        if (deltaY > 0) {
          // 스와이프 업 (다음 단계)
          setStep(prev => Math.min(3, prev + 1));
        } else {
          // 스와이프 다운 (이전 단계)
          setStep(prev => Math.max(0, prev - 1));
        }
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [step, isAnimating]);

  return (
    <div 
      className="relative w-screen h-screen bg-black text-white font-sans overflow-hidden select-none cursor-default"
    >
      {/* 2D 일반 전체화면 캔버스 */}
      <div className="relative w-full h-full overflow-hidden">

        {/* ============================================================ */}
        {/* ============================================================ */}
        {/* STEP 0: 1번 도시 전체화면 비디오 */}
        {/* ============================================================ */}
        <div 
          className="absolute inset-0 w-full h-full transition-opacity duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden"
          style={{
            opacity: step === 0 ? 1 : 0,
            pointerEvents: step === 0 ? 'auto' : 'none',
          }}
        >
          <video 
            autoPlay 
            loop 
            muted 
            playsInline 
            className="w-full h-full object-cover scale-[1.15] origin-left"
          >
            <source src="/images/City_skyline_above_lake_ocean_202607211812.mp4" type="video/mp4" />
          </video>
        </div>

        {/* ============================================================ */}
        {/* STEP 1: 2번 사무실 전체화면 비디오 */}
        {/* ============================================================ */}
        <div 
          className="absolute inset-0 w-full h-full transition-opacity duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden"
          style={{
            opacity: step === 1 ? 1 : 0,
            pointerEvents: step === 1 ? 'auto' : 'none',
          }}
        >
          <video 
            autoPlay 
            loop 
            muted 
            playsInline 
            className="w-full h-full object-cover scale-[1.15] origin-right"
          >
            <source src="/images/Employees_working_in_modern_office_202607211736.mp4" type="video/mp4" />
          </video>
        </div>



        {/* ============================================================ */}
        {/* STEP 0 타이틀 오버레이 (절대 안 잘리는 좌측 안전 패딩) */}
        {/* ============================================================ */}
        <div 
          className={`absolute inset-0 z-20 flex flex-col justify-center p-8 md:p-16 lg:p-20 transition-all duration-500 ${
            step === 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="w-full max-w-4xl">
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none mb-6 drop-shadow-[0_4px_25px_rgba(0,0,0,0.9)]">
              {t('비즈니스의 모든 흐름이')}<br />
              <span className="text-cyan-400 drop-shadow-[0_0_30px_rgba(34,211,238,0.5)]">
                {t('투명해지는 순간.')}</span>
            </h1>
            <p className="text-lg md:text-2xl text-gray-200 font-light drop-shadow-md max-w-2xl leading-relaxed">
              {t('스크롤을 내려 글로벌 공급망 내부의 실시간 AI 모듈로 진입하세요.')}</p>
          </div>
        </div>

        {/* ============================================================ */}
        {/* STEP 2 HUD: 18대 모듈 기능 패널 */}
        {/* ============================================================ */}
        <div 
          className={`absolute inset-0 z-30 flex items-center justify-center p-4 md:p-10 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            (step === 2) ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-90 pointer-events-none'
          }`}
        >
          <div className="relative w-full max-w-7xl h-[85vh] bg-black/90 backdrop-blur-3xl border border-zinc-800 rounded-2xl p-6 md:p-10 flex flex-col justify-between shadow-2xl overflow-hidden">
            
            <div className="relative z-10 flex items-center justify-between border-b border-zinc-800/80 pb-5 mb-6">
              <div className="flex items-center gap-3">
                <span className="w-2 h-2 rounded-full bg-zinc-500 animate-pulse" />
                <h2 className="text-lg font-semibold text-zinc-100 tracking-wide">COBILONE CORE MODULES</h2>
              </div>
              <span className="text-[11px] text-zinc-500 font-mono tracking-widest">18 FACT-BASED MODULES</span>
            </div>

            {/* 18개 모듈 목록 */}
            <div ref={innerScrollRef} className="relative z-10 flex-1 overflow-y-auto pr-4 custom-scrollbar grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                { title: "스마트 재고/창고 관리", desc: "글로벌 거점 재고 실시간 파악 및 입출고 자동화\n바코드 스캔 연동 및 다중 창고 재고 이동 추적", icon: Layers },
                { title: "AI 자원 BOM 산출", desc: "부품 및 원자재 결품 리스크 사전 예측 및 차단\n과거 생산 데이터 분석을 통한 최적 발주 수량 제안", icon: Cpu },
                { title: "SCM 배송 피킹 트래킹", desc: "물류 이동 경로 및 배송 상태 1초 단위 투명 제공\n도착 예정 시간(ETA) 계산 및 지연 알림 자동 발송", icon: Truck },
                { title: "글로벌 영업/발주 통합", desc: "전 세계 지사 및 협력사 발주 데이터 중앙 일원화\n환율 자동 적용 및 국가별 맞춤형 인보이스 발행", icon: Globe },
                { title: "자동화 회계/자금 흐름", desc: "재고 입출고 및 영업 데이터 기반 회계 장부 연동\n실시간 현금 흐름 모니터링 및 재무제표 자동 생성", icon: LineChart },
                { title: "B2B 구독 및 자동 과금", desc: "포트원 연동 정기 결제 인보이스\n고객 등급별 과금 플랜 및 미납 내역 자동 팔로업", icon: RefreshCcw },
                { title: "지출 캘린더/예산 통제", desc: "부서별, 프로젝트별 예산 통제 및 지출 내역 시각화\n초과 지출 알림 및 분기별 재무 건전성 리포트 제공", icon: Calendar },
                { title: "반품/클레임 프로세스", desc: "고객 클레임 접수부터 환불까지의 원클릭 간소화\n불량 유형 데이터화를 통한 품질 개선 인사이트 도출", icon: RotateCcw },
                { title: "다국어 모바일 전자결재", desc: "언어 장벽 없는 지사 간 실시간 결재 라인 구축\n모바일 알림 기반의 신속한 의사결정 프로세스 지원", icon: FileSignature },
                { title: "글로벌 HR/직원 관리", desc: "지사별 임직원 근무 스케줄링 및 근태 통합 관리\n조직도 연동 및 부서별 업무 리소스 효율성 분석", icon: Users },
                { title: "협력사 통합 CRM", desc: "수백 개 거래처의 커뮤니케이션 히스토리 중앙 보존\n미팅 내역, 계약서, 발주 이력의 단일 창구화(SSOT)", icon: Network },
                { title: "실시간 보안 메신저", desc: "사내 주요 데이터 유출 방지용 폐쇄형 워크스페이스\nERP 데이터 딥링크 공유 및 업무 스레드 분리 지원", icon: Lock },
                { title: "전사 지식 커뮤니티", desc: "사내 노하우 및 업무 매뉴얼의 자산화 게시판 운영\n권한별 열람 통제 및 부서 간 문서 공동 편집 기능", icon: BookOpen },
                { title: "AI 사내 RAG 비서", desc: "로컬 LLM 기반의 보안 철저 대화형 데이터 분석 비서\n자연어 질의로 재고 수량 및 매출 지표 즉각 답변", icon: Bot },
                { title: "AI 엑셀 대량 업로드", desc: "복잡한 레거시 엑셀 양식을 AI가 인지하여 자동 매핑\n대규모 데이터 마이그레이션 시 수작업 오류 원천 차단", icon: FileSpreadsheet },
                { title: "AI 회의록 요약", desc: "화상 회의 음성 텍스트 변환 및 핵심 안건 자동 요약\n회의 결론 기반의 실무자용 To-Do 리스트 자동 생성", icon: Mic },
                { title: "경영진 AI 대시보드", desc: "CEO 및 임원진을 위한 핵심 경영 지표 통합 시각화\n시장 트렌드 및 재무 리스크 사전 감지 알림 제공", icon: LayoutDashboard },
                { title: "시스템 공지 & 지원", desc: "전사 긴급 공지망 및 24시간 장애 접수 헬프데스크\n버전 업데이트 노트 및 실시간 사용자 피드백 수집", icon: Headset },
              ].map((item, idx) => {
                const IconComponent = item.icon;
                return (
                  <div 
                    key={idx}
                    className="transition-all ease-[cubic-bezier(0.16,1,0.3,1)]"
                    style={{
                      transitionDuration: '800ms',
                      transitionDelay: `${step === 2 ? idx * 0.05 : 0}s`,
                      opacity: step === 2 ? 1 : 0,
                      transform: step === 2 ? 'translateY(0) scale(1)' : 'translateY(60px) scale(0.9)',
                    }}
                  >
                    <div className="h-full group relative rounded-xl border border-zinc-800 bg-zinc-950 p-6 shadow-sm transition-all duration-300 ease-in-out hover:-translate-y-1 hover:border-zinc-600 hover:bg-zinc-900/50 hover:shadow-lg">
                      {/* 모듈 번호 */}
                      <div className="absolute top-6 right-6 text-[10px] font-mono text-zinc-600 opacity-60">MODULE {(idx + 1).toString().padStart(2, '0')}</div>

                      {/* 아이콘 컨테이너 */}
                      <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-zinc-900 text-zinc-400 border border-zinc-800 transition-colors duration-300 group-hover:border-zinc-500 group-hover:bg-zinc-800 group-hover:text-zinc-100 group-hover:shadow-[0_0_15px_rgba(255,255,255,0.1)]">
                        <IconComponent className="h-5 w-5 stroke-[1.5]" />
                      </div>

                      {/* 타이틀 & 설명 */}
                      <h3 className="text-base font-semibold text-zinc-100 transition-colors">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm text-zinc-400 leading-relaxed whitespace-pre-line">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="relative z-10 pt-5 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono">
              <span>SCROLL TO BOTTOM & WHEEL DOWN TO EXIT</span>
              <span>STEP 2 / 2</span>
            </div>

          </div>
        </div>

      </div>

      {/* ============================================================ */}
      {/* STEP 3: 최종 진입 CTA 화면 */}
      {/* ============================================================ */}
      <div 
        className={`absolute inset-0 z-30 flex flex-col items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          step === 3 ? 'opacity-100 scale-100 pointer-events-auto' : 'opacity-0 scale-95 pointer-events-none'
        }`}
      >
        <div className="text-center mb-24 px-4">
          <h1 className="text-4xl md:text-6xl font-bold text-white mb-6 tracking-tight leading-tight">
            {t('압도적인 비즈니스 효율,')}<br/>{t('지금 경험할 차례입니다.')}</h1>
          <p className="text-lg md:text-xl text-zinc-400 mb-10">
            {t('COBIL-ONE 플랫폼과 함께 당신의 업무를 한 차원 높이세요.')}</p>
          
          {/* 14일 무료 체험 강조 뱃지 */}
          <div className="flex justify-center mb-8">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-950/30 border border-cyan-500/30 text-cyan-400 text-sm font-medium">
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>
              {t('신규 가입 시 14일간 모든 모듈 무제한 무료 체험')}</div>
          </div>

          <a 
            href="/dashboard" 
            className="inline-flex items-center justify-center px-10 py-5 bg-white text-black rounded-full font-bold text-lg hover:bg-zinc-200 hover:scale-105 transition-all shadow-[0_0_40px_rgba(255,255,255,0.2)]"
          >
            {t('COBIL-ONE 시작하기')}</a>
        </div>
      </div>

      {/* 모바일 전용 하단 고정 진입 CTA 바 (휴대폰 진입 가로막힘 원천 차단) */}
      <div className="md:hidden fixed bottom-4 left-4 right-4 z-50 p-2 bg-black/80 backdrop-blur-md rounded-2xl border border-white/20 shadow-2xl flex items-center justify-between">
        <div className="pl-2">
          <span className="text-xs font-black text-white block">{t('COBIL-ONE ERP')}</span>
          <span className="text-[10px] text-cyan-400 font-bold">{t('14일 무상 무제한 체험')}</span>
        </div>
        <a
          href="/dashboard"
          className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-extrabold text-xs rounded-xl shadow-md active:scale-95 transition-transform"
        >
          {t('지금 시작하기')}
        </a>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.05); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(6, 182, 212, 0.5); border-radius: 10px; }
      `}</style>

    </div>
  );
}
