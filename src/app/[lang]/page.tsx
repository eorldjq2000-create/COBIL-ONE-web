"use client";

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { Globe, Plus, Check, Users, Database, Layers } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { getRouteLocale } from "@/utils/locale";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import Footer from '@/components/Footer';
import { MODULE_DATA } from '@/data/landingModules';
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import LiquidGlassCard from "@/components/common/LiquidGlassCard";

const formatCurrency = (val: any) => Number(val || 0).toLocaleString();


export default function CinematicLanding() {
  const { t, lang, setLang } = useLanguage();
  const { isAutoScrapingReady } = useFeatureFlags();
  const [step, setStep] = useState<number>(0); // 0: 도시 비디오, 1: 사무실 비디오, 2: 모니터 HUD, 3: 가격 및 연동, 4: CTA, 5: 푸터
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [selectedModuleIdx, setSelectedModuleIdx] = useState<number | null>(null);
  const [selectedCoreStrengthIdx, setSelectedCoreStrengthIdx] = useState<number | null>(null);
  
  const [basePrice, setBasePrice] = useState<number>(10000);

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, "SystemConfig", "Pricing"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const price = data.priceCore ?? 10000;
        const discount = data.discountCore ?? 0;
        setBasePrice(Math.floor(price * (1 - discount / 100)));
      } else {
        setBasePrice(10000);
      }
    });
    return () => unsubscribe();
  }, []);

  // 모달 제어용 Esc 키 및 body 스크롤 방지
  useEffect(() => {
    if (selectedModuleIdx !== null || selectedCoreStrengthIdx !== null) {
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setSelectedModuleIdx(null);
          setSelectedCoreStrengthIdx(null);
        }
      };
      window.addEventListener('keydown', handleEsc);
      document.body.style.overflow = 'hidden';
      return () => {
        window.removeEventListener('keydown', handleEsc);
        document.body.style.overflow = '';
      };
    }
  }, [selectedModuleIdx, selectedCoreStrengthIdx]);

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
          else if (step === 3) setStep(4);
          else if (step === 4) setStep(5);
        } else {
          if (step === 5) setStep(4);
          else if (step === 4) setStep(3);
          else if (step === 3) setStep(2);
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
          setStep(prev => Math.min(5, prev + 1));
        } else {
          // 스와이프 다운 (이전 단계)
          setStep(prev => Math.max(0, prev - 1));
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (selectedModuleIdx !== null || selectedCoreStrengthIdx !== null) return;
      if (isAnimating) return;

      if (e.key === 'ArrowDown' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault();
        setIsAnimating(true);
        setStep(prev => Math.min(5, prev + 1));
        setTimeout(() => setIsAnimating(false), 900);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault();
        setIsAnimating(true);
        setStep(prev => Math.max(0, prev - 1));
        setTimeout(() => setIsAnimating(false), 900);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [step, isAnimating, selectedModuleIdx, selectedCoreStrengthIdx]);

  return (
    <div 
      className="relative w-screen h-screen bg-black text-white font-sans overflow-hidden select-none cursor-default"
    >
      {/* 글로벌 다국어 선택 드롭다운 (우측 상단 고정) */}
      <div className="absolute top-6 right-6 z-[200] flex items-center gap-2 pointer-events-auto">
        <Globe className="w-4 h-4 text-white/80" />
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as any)}
          className="bg-black/40 border border-white/20 text-white text-xs pl-3 pr-7 py-1.5 rounded-lg backdrop-blur-md outline-none cursor-pointer hover:bg-black/60 transition-colors appearance-none"
          style={{ backgroundImage: "url(\"data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")", backgroundRepeat: 'no-repeat', backgroundPosition: 'right 6px center', backgroundSize: '12px' }}
        >
          <option value="KO" className="bg-zinc-900 text-white">KR - 한국어</option>
          <option value="EN" className="bg-zinc-900 text-white">EN - English</option>
          <option value="JP" className="bg-zinc-900 text-white">JP - 日本語</option>
          <option value="ZH" className="bg-zinc-900 text-white">ZH - 中文</option>
        </select>
      </div>

      {/* AEO: JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "SoftwareApplication",
            "name": "COBIL-ONE",
            "applicationCategory": "BusinessApplication",
            "operatingSystem": "Web, iOS, Android PWA",
            "offers": {
              "@type": "Offer",
              "price": "10000",
              "priceCurrency": "KRW"
            },
            "description": "다국어 지원 글로벌 B2B SaaS ERP. 재고 오차율 0%, 월결산 70% 단축, IFRS 18 회계 기준 지원."
          })
        }}
      />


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
            poster="/images/city-skyline.webp"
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
            preload="none"
            poster="/images/Office_worker_looking_at_monitor_202607211742.jpeg"
            className="w-full h-full object-cover scale-[1.15] origin-right"
          >
            <source src="/images/Employees_working_in_modern_office_202607211736.mp4" type="video/mp4" />
          </video>
        </div>



        {/* ============================================================ */}
        {/* STEP 0 타이틀 오버레이 (절대 안 잘리는 좌측 안전 패딩) */}
        {/* ============================================================ */}
        <div 
          className={`absolute inset-0 z-20 flex flex-col justify-center p-8 md:p-16 lg:p-20 transition-all duration-500 bg-gradient-to-r from-black/90 via-black/50 to-transparent ${
            step === 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="w-full max-w-4xl">
            <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-none mb-6 drop-shadow-[0_4px_30px_rgba(0,0,0,1)]">
              {t('landing.step0.title1')}<br />
              <span className="text-cyan-400 drop-shadow-[0_0_40px_rgba(34,211,238,0.8)]">
                {t('landing.step0.title2')}</span>
            </h1>
            <p className="text-lg md:text-2xl text-gray-100 font-light drop-shadow-[0_2px_10px_rgba(0,0,0,1)] max-w-2xl leading-relaxed">
              {t('landing.step0.desc')}</p>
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
                <h2 className="text-lg font-semibold text-zinc-100 tracking-wide">{t('landing.step2.hud1')}</h2>
              </div>
              <span className="text-[11px] text-zinc-500 font-mono tracking-widest">{t('landing.step2.hud2')}</span>
            </div>

            {/* 18개 모듈 목록 (Bento-Box 구조 적용) */}
            <div ref={innerScrollRef} className="relative z-10 flex-1 overflow-y-auto pr-4 custom-scrollbar grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 auto-rows-max">
              {MODULE_DATA.map((item, idx) => {
                const IconComponent = item.icon;
                // Bento-box layout: 0, 3번 인덱스를 크고 화려하게 배치
                const isLarge = idx === 0 || idx === 3;
                
                return (
                  <div 
                    key={idx}
                    className={`transition-all ease-[cubic-bezier(0.16,1,0.3,1)] ${isLarge ? 'md:col-span-2 lg:col-span-2 row-span-2' : 'col-span-1'}`}
                    style={{
                      transitionDuration: '800ms',
                      transitionDelay: `${step === 2 ? idx * 0.05 : 0}s`,
                      opacity: step === 2 ? 1 : 0,
                      transform: step === 2 ? 'translateY(0) scale(1)' : 'translateY(60px) scale(0.9)',
                    }}
                  >
                    <LiquidGlassCard
                      onClick={() => setSelectedModuleIdx(idx)}
                      className="h-full group !p-6 transition-all duration-300 ease-in-out hover:-translate-y-1 !border-zinc-800/80 hover:!border-zinc-500/50 !bg-zinc-950/80 hover:!bg-zinc-900/90 cursor-pointer"
                      bgImage={isLarge ? "/cybernetic_dashboard_bg.webp" : undefined}
                      bgClassName="opacity-20 transition-opacity group-hover:opacity-30"
                    >

                      {/* 모듈 번호 */}
                      <div className="absolute top-0 right-0 text-[10px] font-mono text-zinc-500 opacity-60 group-hover:text-cyan-400 group-hover:opacity-100 transition-colors">MODULE {(idx + 1).toString().padStart(2, '0')}</div>

                      {/* 아이콘 컨테이너 */}
                      <div className={`relative mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 transition-all duration-300 group-hover:bg-zinc-800/80 group-hover:scale-110 ${isLarge ? 'text-cyan-400 border-cyan-900/50 group-hover:shadow-[0_0_20px_rgba(34,211,238,0.4)]' : 'text-zinc-400 group-hover:text-zinc-100 group-hover:border-zinc-600'}`}>
                        <IconComponent className="h-6 w-6 stroke-[1.5]" />
                      </div>

                      {/* 타이틀 & 설명 */}
                      <h3 className={`relative text-base font-bold transition-colors ${isLarge ? 'text-white text-lg' : 'text-zinc-200 group-hover:text-white'}`}>
                        {t(item.titleKey)}
                      </h3>
                      <p className={`relative mt-2 text-sm leading-relaxed whitespace-pre-line ${isLarge ? 'text-zinc-300 mt-3' : 'text-zinc-400'}`}>
                        {t(item.descKey)}
                      </p>
                    </LiquidGlassCard>
                  </div>
                );
              })}
            </div>

            <div className="relative z-10 pt-5 border-t border-zinc-800/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono">
              <span>{t('landing.step2.hud3')}</span>
              <span>{t('landing.step2.hud4')}</span>
            </div>

          </div>
        </div>

      </div>

      {/* ============================================================ */}
      {/* STEP 3: 가격 및 연동 시너지 화면 (신규) */}
      {/* ============================================================ */}
      <div 
        className={`absolute inset-0 z-30 flex items-center justify-center transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden ${
          step >= 3 ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        } ${step >= 4 ? '-translate-y-full opacity-0' : 'translate-y-0'}`}
      >
        <div className="absolute inset-0 bg-zinc-950">
          {/* Animated SVG Data Flow Background */}
          {/* Animated SVG Data Flow Background (High-tech Multi-layer) */}
          <svg className="absolute inset-0 w-full h-full opacity-30" style={{ willChange: 'transform', transform: 'translateZ(0)' }} xmlns="http://www.w3.org/2000/svg">
            <defs>
              <linearGradient id="stream-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(34, 211, 238, 0)" />
                <stop offset="50%" stopColor="rgba(34, 211, 238, 0.8)" />
                <stop offset="100%" stopColor="rgba(34, 211, 238, 0)" />
              </linearGradient>
              <linearGradient id="stream-purple" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(168, 85, 247, 0)" />
                <stop offset="50%" stopColor="rgba(168, 85, 247, 0.8)" />
                <stop offset="100%" stopColor="rgba(168, 85, 247, 0)" />
              </linearGradient>
              <linearGradient id="stream-blue" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(59, 130, 246, 0)" />
                <stop offset="50%" stopColor="rgba(59, 130, 246, 0.8)" />
                <stop offset="100%" stopColor="rgba(59, 130, 246, 0)" />
              </linearGradient>
            </defs>
            {Array.from({ length: 15 }).map((_, i) => {
              const startY = 100 + (i * 70);
              const cpY1 = startY - 150 + (i % 3) * 100;
              const cpY2 = startY - 150 + (i % 4) * 100;
              const dur = 3 + (i % 5);
              const dash = 50 + (i * 10);
              const colors = ['url(#stream-cyan)', 'url(#stream-purple)', 'url(#stream-blue)'];
              const strokeColor = colors[i % 3];
              return (
                <path 
                  key={i} 
                  d={`M-200 ${startY} C 400 ${cpY1}, 800 ${cpY2}, 2000 ${startY + 200}`} 
                  fill="transparent" 
                  stroke={strokeColor} 
                  strokeWidth={1 + (i % 2)} 
                  strokeDasharray={`${dash} ${dash}`} 
                  strokeDashoffset="0"
                >
                  <animate attributeName="stroke-dashoffset" values={`${dash * 2};0`} dur={`${dur}s`} repeatCount="indefinite" />
                </path>
              );
            })}
          </svg>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-cyan-900/10 via-zinc-950/80 to-zinc-950"></div>
        </div>

        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          {/* Left: Module Assembly UI */}
          <div className="flex flex-col items-center justify-center gap-6">
            <div className="text-center mb-4">
              <h2 className="text-3xl md:text-5xl font-black text-white mb-4 tracking-tight drop-shadow-md break-keep whitespace-pre-line">
                {t('landing.step3.title1')}
              </h2>
              <p className="text-zinc-400 text-lg max-w-lg mx-auto break-keep">
                {t('landing.step3.desc')}
              </p>
            </div>
            
            <div className="relative flex flex-col items-center w-full max-w-xl">
              <LiquidGlassCard className="w-full mb-4 !p-6 !bg-cyan-950/30 !border-cyan-500/30 shadow-[0_0_30px_rgba(34,211,238,0.15)] transition-all duration-300 hover:-translate-y-1 hover:!border-cyan-400/60">
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-cyan-900/50 flex items-center justify-center text-cyan-400">
                      <Database className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-white font-bold">{t('landing.step3.base_platform')}</div>
                      <div className="text-xs text-cyan-400">{t('landing.step3.core_module')}</div>
                    </div>
                  </div>
                  <div className="text-lg font-black text-white">{formatCurrency(basePrice)}</div>
                </div>
              </LiquidGlassCard>
              <Plus className="text-zinc-600 mb-4 w-6 h-6" />
              <LiquidGlassCard className="w-full mb-4 !p-6 !bg-zinc-900/80 !border-cyan-500/40 shadow-[0_0_30px_rgba(34,211,238,0.05)] transition-all duration-300 hover:-translate-y-1 hover:!border-cyan-400/50">
                <div className="flex flex-col gap-4 relative">
                {/* 14일 무료 체험 배지 (Neon Pulse) */}
                <div className="relative -mt-3 mb-4 mx-auto px-4 py-1 bg-cyan-500/20 border border-cyan-400 rounded-full text-cyan-300 text-xs font-bold whitespace-nowrap shadow-[0_0_15px_rgba(34,211,238,0.5)] flex items-center gap-2 z-10 backdrop-blur-sm w-max">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
                  </span>
                  {t('landing.step3.free_trial')}
                </div>

                <div className="text-center text-zinc-400 font-semibold mb-2">{t('landing.step3.assemble_module')}</div>
                
                {/* Marquee Row 1 */}
                <div className="animate-marquee gap-3">
                  {[...MODULE_DATA.slice(0, 4), ...MODULE_DATA.slice(0, 4)].map((mod, i) => (
                    <div 
                      key={`row1-${i}`} 
                      onClick={() => setSelectedModuleIdx(i % 4)}
                      className="flex flex-col items-center justify-center min-w-[110px] shrink-0 gap-2 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 shadow-[0_0_10px_rgba(255,255,255,0.05)]">
                        <mod.icon className="w-6 h-6" />
                      </div>
                      <div className="whitespace-nowrap text-xs text-gray-200 font-medium w-full text-center">{t(mod.titleKey)}</div>
                    </div>
                  ))}
                </div>

                {/* Marquee Row 2 (Reverse) */}
                <div className="animate-marquee-reverse gap-3">
                  {[...MODULE_DATA.slice(4, 8), ...MODULE_DATA.slice(4, 8)].map((mod, i) => (
                    <div 
                      key={`row2-${i}`} 
                      onClick={() => setSelectedModuleIdx((i % 4) + 4)}
                      className="flex flex-col items-center justify-center min-w-[110px] shrink-0 gap-2 opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 shadow-[0_0_10px_rgba(255,255,255,0.05)]">
                        <mod.icon className="w-6 h-6" />
                      </div>
                      <div className="whitespace-nowrap text-xs text-gray-200 font-medium w-full text-center">{t(mod.titleKey)}</div>
                    </div>
                  ))}
                </div>
                </div>
              </LiquidGlassCard>
            </div>
          </div>

          {/* Right: 3 Core Strengths */}
          <div className="flex flex-col gap-4">
            <LiquidGlassCard 
              onClick={() => setSelectedCoreStrengthIdx(0)}
              className="!p-6 !bg-zinc-900/40 !border-zinc-800 transition-all duration-300 ease-in-out hover:-translate-y-1 hover:!border-blue-400/50 cursor-pointer"
            >
              <div className="flex items-start gap-4">
                <div className="mt-1 bg-blue-500/20 text-blue-400 p-2 rounded-lg"><Database className="w-5 h-5" /></div>
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">{t('landing.step3.card1.title')}</h3>
                  <div className="text-blue-400 font-black mb-2">{t('landing.step3.card1.price').replace('{price}', basePrice.toLocaleString('ko-KR'))}</div>
                  <p className="text-sm text-zinc-400">{t('landing.step3.card1.desc')}</p>
                </div>
              </div>
            </LiquidGlassCard>
            
            <LiquidGlassCard 
              onClick={() => setSelectedCoreStrengthIdx(1)}
              className="!p-6 !bg-zinc-900/40 !border-zinc-800 transition-all duration-300 ease-in-out hover:-translate-y-1 hover:!border-purple-400/50 cursor-pointer"
            >
              <div className="flex items-start gap-4">
                <div className="mt-1 bg-purple-500/20 text-purple-400 p-2 rounded-lg"><Users className="w-5 h-5" /></div>
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">{t('landing.step3.card2.title')}</h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">{t('landing.step3.card2.desc')}</p>
                </div>
              </div>
            </LiquidGlassCard>

            <LiquidGlassCard 
              onClick={() => setSelectedCoreStrengthIdx(2)}
              className="!p-6 !bg-zinc-900/40 !border-zinc-800 transition-all duration-300 ease-in-out hover:-translate-y-1 hover:!border-cyan-400/50 cursor-pointer"
            >
              <div className="flex items-start gap-4">
                <div className="mt-1 bg-cyan-500/20 text-cyan-400 p-2 rounded-lg"><Layers className="w-5 h-5" /></div>
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">{t('landing.step3.card3.title')}</h3>
                  <p className="text-sm text-zinc-400 leading-relaxed">{t('landing.step3.card3.desc')}</p>
                </div>
              </div>
            </LiquidGlassCard>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* STEP 4: 최종 진입 CTA 화면 (마지막 랜딩 이미지 배경) */}
      {/* ============================================================ */}
      <div 
        className={`absolute inset-0 z-30 flex flex-col items-center justify-center transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden ${
          step >= 4 ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        } ${step === 5 ? '-translate-y-20 scale-95 opacity-50' : 'translate-y-0 scale-100'}`}
      >
        {/* CSS Background Image with slow zoom animation */}
        <div 
          className={`absolute inset-0 w-full h-full bg-cover bg-center ${step === 4 ? 'animate-slow-zoom' : ''}`} 
          style={{ backgroundImage: "url('https://pub-c0ea6c312c9d4e518561e63f0d97b78b.r2.dev/City_street_view_skyscrapers_trees_202608101357.jpeg')" }}
        />
        
        {/* Dark Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />

        {/* CTA Content (Glassmorphism + Fade Up) */}
        <div 
          className={`relative z-10 text-center mb-24 px-8 py-14 max-w-4xl mx-4 rounded-3xl border border-white/10 bg-white/5 backdrop-blur-md shadow-2xl transition-all duration-1000 delay-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            step === 4 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-16'
          }`}
        >
          <h1 className="text-4xl md:text-6xl font-extrabold text-white mb-6 tracking-tight leading-tight drop-shadow-md">
            {t('landing.step4.title1')}<br/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500">
              {t('landing.step4.title2')}
            </span>
          </h1>
          <p className="text-lg md:text-xl text-zinc-300 mb-10 drop-shadow-sm font-medium">
            {t('landing.step4.desc')}
          </p>
          
          {/* 14일 무료 체험 강조 뱃지 */}
          <div className="flex justify-center mb-10">
            <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-cyan-950/40 border border-cyan-500/40 text-cyan-300 text-sm font-bold shadow-[0_0_15px_rgba(34,211,238,0.2)]">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-500"></span>
              </span>
              {t('landing.step4.badge')}
            </div>
          </div>

          <Link 
            href={`/${getRouteLocale(lang)}/login`} 
            className="inline-flex items-center justify-center px-10 py-5 bg-white text-black rounded-full font-black text-lg hover:bg-zinc-200 hover:scale-105 hover:shadow-[0_0_40px_rgba(255,255,255,0.4)] transition-all duration-300 shadow-[0_0_20px_rgba(255,255,255,0.15)]"
          >
            {t('landing.step4.cta')}
          </Link>
        </div>
      </div>

      {/* ============================================================ */}
      {/* STEP 5: 숨겨진 하단 푸터 (마지막 스크롤 시 슬라이드 업) */}
      {/* ============================================================ */}
      <div 
        className={`absolute bottom-0 w-full z-40 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] bg-black ${
          step === 5 ? 'translate-y-0' : 'translate-y-full'
        }`}
      >
        <Footer />
      </div>

      {/* 모바일 전용 하단 고정 진입 CTA 바 (휴대폰 진입 가로막힘 원천 차단) */}
      <div className="md:hidden fixed bottom-4 left-4 right-4 z-50 p-2 bg-black/80 backdrop-blur-md rounded-2xl border border-white/20 shadow-2xl flex items-center justify-between">
        <div className="pl-2">
          <span className="text-xs font-black text-white block">{t('landing.mobile.title')}</span>
          <span className="text-[10px] text-cyan-400 font-bold">{t('landing.mobile.badge')}</span>
        </div>
        <Link
          href={`/${getRouteLocale(lang)}/login`}
          className="px-5 py-2.5 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-extrabold text-xs rounded-xl shadow-md active:scale-95 transition-transform"
        >
          {t('landing.mobile.cta')}
        </Link>
      </div>

      {/* ============================================================ */}
      {/* 프리미엄 모듈 상세 뷰 (Glassmorphism Modal) */}
      {/* ============================================================ */}
      {selectedModuleIdx !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          {/* Backdrop */}
          <div 
            className="absolute inset-0 bg-black/60 backdrop-blur-md cursor-pointer transition-opacity duration-300"
            onClick={() => setSelectedModuleIdx(null)}
          />
          {/* Modal Content */}
          <div className="relative w-full max-w-2xl bg-zinc-950/80 backdrop-blur-2xl border border-zinc-800/80 rounded-2xl p-6 md:p-8 shadow-[0_0_50px_rgba(0,0,0,0.8)] animate-in fade-in zoom-in-95 duration-300">
            <button 
              onClick={() => setSelectedModuleIdx(null)}
              className="absolute top-6 right-6 text-zinc-400 hover:text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            {(() => {
              const mod = MODULE_DATA[selectedModuleIdx];
              const IconComp = mod.icon;
              return (
                <div className="flex flex-col gap-6">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center justify-center w-14 h-14 rounded-xl bg-zinc-900 border border-zinc-800 text-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.2)]">
                      <IconComp className="w-7 h-7" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold text-white">{t(mod.titleKey)}</h2>
                      <p className="text-sm text-cyan-400 font-mono mt-1">MODULE {(selectedModuleIdx + 1).toString().padStart(2, '0')}</p>
                    </div>
                  </div>
                  
                  <div className="space-y-4 text-zinc-300 leading-relaxed whitespace-pre-line text-sm md:text-base border-t border-zinc-800/80 pt-6">
                    <p className="font-semibold text-white mb-2">{t('landing.modal.features')}</p>
                    <ul className="space-y-3">
                      {mod.features.map((feat, i) => (
                        <li key={i} className="flex flex-col gap-1 w-full bg-zinc-900/40 rounded-lg p-3 border border-zinc-800/60 hover:bg-zinc-800/50 transition-colors">
                          <details className="group">
                            <summary className="flex items-center gap-3 cursor-pointer select-none text-white hover:text-cyan-400 transition-colors list-none outline-none">
                              <svg className="w-5 h-5 text-cyan-500 shrink-0 group-open:rotate-90 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                              <span className="font-semibold text-sm">{t(feat.key)}</span>
                            </summary>
                            <p className="mt-3 text-[13px] text-zinc-400 pl-8 leading-relaxed">
                              {feat.key === 'landing.core.m5.f3'
                                ? t(isAutoScrapingReady ? 'landing.core.m5.f3.desc_auto' : 'landing.core.m5.f3.desc_manual')
                                : t(`${feat.key}.desc`)}
                            </p>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 p-4 rounded-xl bg-cyan-950/30 border border-cyan-900/50">
                    <p className="text-xs font-bold text-cyan-400 uppercase tracking-wider mb-1">{t('landing.modal.benefits')}</p>
                    <p className="text-sm text-cyan-100 font-medium">{t(mod.benefitKey)}</p>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Link 
                      href={`/${getRouteLocale(lang)}/login`}
                      className="px-6 py-3 bg-white text-black font-bold rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95"
                    >
                      {t('landing.modal.cta')}
                    </Link>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 3대 핵심 강점 상세 뷰 (Glassmorphism Modal) */}
      {/* ============================================================ */}
      {selectedCoreStrengthIdx !== null && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div 
            className="absolute inset-0 bg-black/60 backdrop-blur-md cursor-pointer transition-opacity duration-300"
            onClick={() => setSelectedCoreStrengthIdx(null)}
          />
          <div className="relative w-full max-w-2xl bg-zinc-950/80 backdrop-blur-2xl border border-zinc-800/80 rounded-2xl p-6 md:p-8 shadow-[0_0_50px_rgba(0,0,0,0.8)] animate-in fade-in zoom-in-95 duration-300">
            <button 
              onClick={() => setSelectedCoreStrengthIdx(null)}
              className="absolute top-6 right-6 text-zinc-400 hover:text-white transition-colors"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
            </button>

            {(() => {
              const coreStrengths = [
                {
                  id: 1,
                  titleKey: 'landing.step3.card1.title',
                  icon: Database,
                  colorClass: 'text-blue-400',
                  bgClass: 'bg-blue-900/20 border-blue-500/30',
                  features: ['landing.step3.card1.f1', 'landing.step3.card1.f2', 'landing.step3.card1.f3'],
                  benefitKey: 'landing.step3.card1.benefit'
                },
                {
                  id: 2,
                  titleKey: 'landing.step3.card2.title',
                  icon: Users,
                  colorClass: 'text-purple-400',
                  bgClass: 'bg-purple-900/20 border-purple-500/30',
                  features: ['landing.step3.card2.f1', 'landing.step3.card2.f2', 'landing.step3.card2.f3'],
                  benefitKey: 'landing.step3.card2.benefit'
                },
                {
                  id: 3,
                  titleKey: 'landing.step3.card3.title',
                  icon: Layers,
                  colorClass: 'text-cyan-400',
                  bgClass: 'bg-cyan-900/20 border-cyan-500/30',
                  features: ['landing.step3.card3.f1', 'landing.step3.card3.f2', 'landing.step3.card3.f3'],
                  benefitKey: 'landing.step3.card3.benefit'
                }
              ];
              const core = coreStrengths[selectedCoreStrengthIdx];
              const IconComp = core.icon;
              return (
                <div className="flex flex-col gap-6">
                  <div className="flex items-center gap-4">
                    <div className={`flex items-center justify-center w-14 h-14 rounded-xl border ${core.bgClass} ${core.colorClass}`}>
                      <IconComp className="w-7 h-7" />
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold text-white">{t(core.titleKey)}</h2>
                      <p className={`text-sm font-mono mt-1 ${core.colorClass}`}>CORE STRENGTH 0{core.id}</p>
                    </div>
                  </div>
                  
                  <div className="space-y-4 text-zinc-300 leading-relaxed whitespace-pre-line text-sm md:text-base border-t border-zinc-800/80 pt-6">
                    <p className="font-semibold text-white mb-2">{t('landing.modal.features')}</p>
                    <ul className="space-y-3">
                      {core.features.map((feat, i) => (
                        <li key={i} className="flex items-start gap-3">
                          <svg className={`w-5 h-5 mt-0.5 shrink-0 ${core.colorClass}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                          <span>{t(feat)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className={`mt-4 p-4 rounded-xl border ${core.bgClass}`}>
                    <p className={`text-xs font-bold uppercase tracking-wider mb-1 ${core.colorClass}`}>{t('landing.modal.benefits')}</p>
                    <p className="text-sm text-white font-medium">{t(core.benefitKey)}</p>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Link 
                      href={`/${getRouteLocale(lang)}/login`}
                      className="px-6 py-3 bg-white text-black font-bold rounded-xl hover:bg-zinc-200 transition-colors shadow-lg active:scale-95"
                    >
                      {t('landing.step4.cta')}
                    </Link>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.05); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(6, 182, 212, 0.5); border-radius: 10px; }
      `}</style>

    </div>
  );
}
