"use client";

import React, { useState, useRef, useEffect, useDeferredValue } from "react";
import Link from "next/link";
import Image from "next/image";
import { 
  Package, ShieldCheck, Zap, BarChart, ChevronDown, 
  WifiOff, Users, MessageSquare, Sun, Moon, Calendar 
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "next-themes";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { motion, useScroll, useTransform, useSpring, AnimatePresence } from "motion/react";

// Google Flow 3D Asset Placeholder Component
const HeroSequenceCanvas = ({ scrollYProgress }: { scrollYProgress: any }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // [PRO-TIP] Lerp 기반 물리감 적용 (Framer Motion useSpring)
  // factor 0.1~0.2의 역할을 담당하는 spring 설정
  const physicsProgress = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001
  });

  useEffect(() => {
    // Canvas 렌더링 로직 (향후 Google Flow에서 추출한 WebP 시퀀스로 교체 예정)
    // 현재는 Lerp 값에 따른 회전 큐브 프록시를 렌더링합니다.
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;

    const render = () => {
      const progress = Number(physicsProgress.get() || 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      // Draw a rotating 3D-like placeholder
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(progress * Math.PI * 2);
      ctx.scale(1 + progress * 0.5, 1 + progress * 0.5);
      
      ctx.beginPath();
      ctx.roundRect(-100, -100, 200, 200, 24);
      ctx.fillStyle = "rgba(14, 165, 233, 0.1)"; // cobil-500 with opacity
      ctx.fill();
      ctx.strokeStyle = "rgba(14, 165, 233, 0.5)";
      ctx.lineWidth = 4;
      ctx.stroke();
      
      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };
    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [physicsProgress]);

  return (
    <div className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none overflow-hidden will-change-transform">
      <canvas 
        ref={canvasRef} 
        width={1000} 
        height={1000} 
        className="w-full max-w-3xl aspect-square opacity-60 dark:opacity-40"
      />
    </div>
  );
};

export default function LandingPage() {
  const { appUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isSignupMenuOpen, setIsSignupMenuOpen] = useState(false);
  
  const { scrollYProgress } = useScroll();

  // Scroll Transforms for Hero
  const heroOpacity = useTransform(scrollYProgress, [0, 0.2], [1, 0]);
  const heroScale = useTransform(scrollYProgress, [0, 0.2], [1, 0.95]);
  const heroY = useTransform(scrollYProgress, [0, 0.2], [0, 50]);

  // Scroll Transforms for CTA (Dark mode transition effect)
  const ctaBgOpacity = useTransform(scrollYProgress, [0.8, 1], [0, 1]);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-black text-gray-900 dark:text-gray-100 font-sans selection:bg-blue-500/30">
      
      {/* Header */}
      <header className="fixed top-0 w-full z-50 bg-white/80 dark:bg-black/80 backdrop-blur-md border-b border-gray-200 dark:border-neutral-900 transition-colors">
        <div className="container mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" onClick={(e) => {
              if (window.location.pathname === '/') {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}>
            <Image src="/logo_transparent.png" alt="COBIL-ONE" width={140} height={36} className="object-contain h-8 w-auto block dark:hidden" priority />
            <Image src="/logo_transparent_white.png" alt="COBIL-ONE" width={140} height={36} className="object-contain h-8 w-auto hidden dark:block" priority />
          </Link>
          <div className="flex items-center gap-4">
            {mounted && (
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="p-2 text-neutral-500 hover:text-black dark:hover:text-white transition-colors"
                aria-label="Toggle Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            )}
            {appUser ? (
              <Link href="/dashboard" className="text-sm font-semibold bg-cobil-600 text-white px-4 py-2 rounded-full hover:bg-cobil-500 transition-colors">
                대시보드
              </Link>
            ) : (
              <Link href="/login" className="text-sm font-semibold bg-black text-white dark:bg-white dark:text-black px-5 py-2.5 rounded-full hover:opacity-80 transition-opacity">
                무료로 시작하기
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        
        {/* Section 1: Hero (Scroll-driven) */}
        <section className="relative w-full h-[120vh]">
          {/* Sticky Container */}
          <div className="sticky top-0 h-screen w-full flex flex-col items-center justify-center overflow-hidden">
            
            {/* Canvas Asset */}
            <HeroSequenceCanvas scrollYProgress={scrollYProgress} />

            <motion.div 
              style={{ opacity: heroOpacity, scale: heroScale, y: heroY }}
              className="relative z-10 text-center px-6 will-change-transform"
            >
              <h1 className="text-6xl md:text-8xl font-extrabold tracking-tighter leading-extra-tight mb-8">
                물류부터 생산까지,<br />
                단 하나의 스크롤로 <br className="md:hidden" />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-cobil-500 to-blue-700">통제하다.</span>
              </h1>
              <p className="text-xl md:text-2xl text-neutral-500 dark:text-neutral-400 font-medium tracking-tight max-w-2xl mx-auto mb-12">
                복잡한 마케팅 용어는 배제했습니다.<br />
                압도적인 속도와 완벽한 권한 격리, 코빌원의 실체를 경험하세요.
              </p>
              
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <button className="px-8 py-4 bg-black text-white dark:bg-white dark:text-black rounded-full font-semibold text-lg hover:scale-105 transition-transform duration-300">
                  데모 살펴보기
                </button>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Section 2: Core Philosophy (Bento Grid) */}
        <section className="py-32 bg-neutral-50 dark:bg-neutral-950 relative z-20">
          <div className="container mx-auto px-6 max-w-6xl">
            <div className="mb-20">
              <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6">
                진짜 비즈니스를 위한 <br />
                <span className="text-cobil-600">무결점 아키텍처</span>
              </h2>
              <p className="text-lg text-neutral-500 max-w-xl">
                장식적인 기능은 모두 덜어냈습니다. 기업의 생존을 결정짓는 핵심 요건에만 집중하여 극한의 안정성을 달성했습니다.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 auto-rows-[minmax(300px,auto)]">
              {/* Card 1 */}
              <div className="md:col-span-8 bg-white dark:bg-neutral-900 rounded-3xl p-10 flex flex-col justify-between border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
                <div>
                  <WifiOff className="w-10 h-10 text-orange-500 mb-6" />
                  <h3 className="text-2xl font-bold tracking-tight mb-4">인터넷이 끊겨도 창고는 멈추지 않습니다.</h3>
                  <p className="text-neutral-500 leading-relaxed text-lg">
                    강력한 오프라인 PWA 기술로 네트워크 음영 지역에서도 재고 실사가 가능합니다. 
                    연결이 복구되는 즉시 서버와 완벽하게 동기화됩니다.
                  </p>
                </div>
              </div>
              
              {/* Card 2 */}
              <div className="md:col-span-4 bg-cobil-600 rounded-3xl p-10 flex flex-col justify-between text-white shadow-lg">
                <div>
                  <ShieldCheck className="w-10 h-10 text-white/80 mb-6" />
                  <h3 className="text-2xl font-bold tracking-tight mb-4">철벽 권한 격리</h3>
                  <p className="text-cobil-100 leading-relaxed">
                    영업은 매출만, 창고는 재고만. Zero-Trust 기반으로 설계된 권한 시스템이 실수와 악의적 접근을 원천 차단합니다.
                  </p>
                </div>
              </div>

              {/* Card 3 */}
              <div className="md:col-span-4 bg-neutral-900 dark:bg-neutral-800 rounded-3xl p-10 flex flex-col justify-between text-white border border-transparent dark:border-neutral-700">
                <div>
                  <Zap className="w-10 h-10 text-yellow-400 mb-6" />
                  <h3 className="text-2xl font-bold tracking-tight mb-4">1-by-1 락킹 스크롤</h3>
                  <p className="text-neutral-400 leading-relaxed">
                    대시보드의 끝없는 정보의 바다에서 길을 잃지 마세요. 스크롤 스냅 기술이 도입된 숏츠형 뷰로 직관성을 극대화했습니다.
                  </p>
                </div>
              </div>

              {/* Card 4 */}
              <div className="md:col-span-8 bg-white dark:bg-neutral-900 rounded-3xl p-10 flex flex-col justify-between border border-neutral-200 dark:border-neutral-800 shadow-sm">
                <div>
                  <Users className="w-10 h-10 text-purple-500 mb-6" />
                  <h3 className="text-2xl font-bold tracking-tight mb-4">AI 기반 온라인 회의 요약</h3>
                  <p className="text-neutral-500 leading-relaxed text-lg">
                    회의록 작성에 낭비되는 시간을 없앱니다. 화상 회의 내용은 AI가 자동으로 요약하고, 권한에 따라 안전하게 배포됩니다.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Dynamic Modules (Show, don't tell) */}
        <section className="py-32 bg-white dark:bg-black relative z-20">
          <div className="container mx-auto px-6 max-w-6xl">
            <div className="text-center mb-20">
              <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6">눈으로 확인하는 실체</h2>
              <p className="text-lg text-neutral-500">실제로 구동되는 코빌원의 압도적인 화면을 확인하십시오.</p>
            </div>

            <div className="w-full bg-neutral-100 dark:bg-neutral-900 rounded-[2.5rem] p-4 md:p-8 border border-neutral-200 dark:border-neutral-800">
              {/* Placeholder for high-fidelity interactive tab system */}
              <div className="flex gap-4 mb-8 overflow-x-auto pb-4 scrollbar-hide">
                {['수주 대시보드', '생산 지시/BOM', '창고 1-by-1 스크롤', '스마트 물류'].map((tab, idx) => (
                  <button 
                    key={idx} 
                    className={`shrink-0 px-6 py-3 rounded-full font-semibold transition-colors ${
                      idx === 0 
                      ? 'bg-black text-white dark:bg-white dark:text-black' 
                      : 'bg-white dark:bg-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <div className="aspect-[16/9] w-full bg-white dark:bg-black rounded-2xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center overflow-hidden relative">
                 <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&q=80')] bg-cover bg-center opacity-20 dark:opacity-40" />
                 <p className="relative font-bold text-2xl text-neutral-400">High-fidelity Mockup Image Area</p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Final CTA */}
        <section className="relative w-full h-screen flex items-center justify-center overflow-hidden bg-black text-white">
          {/* Background Fade Transition driven by Scroll */}
          <motion.div 
            className="absolute inset-0 bg-white pointer-events-none will-change-transform"
            style={{ opacity: useTransform(scrollYProgress, [0.8, 0.95], [1, 0]) }}
          />
          
          <div className="relative z-10 text-center px-6">
            <h2 className="text-5xl md:text-7xl font-bold tracking-tight leading-extra-tight mb-8">
              비즈니스 속도를 <br />
              2배로 높일 준비가 되셨습니까?
            </h2>
            <Link 
              href="/register"
              className="inline-block px-10 py-5 bg-white text-black rounded-full font-bold text-xl hover:scale-105 transition-transform duration-300"
            >
              무료로 시작하기
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
