"use client";

import { useRef, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform, AnimatePresence, MotionValue } from "framer-motion";
import { IconAI, IconHR, IconSCM, IconBOM, IconFinance, IconApproval } from "@/components/landing/ModuleIcons";

const MODULES = [
  { id: "hr", title: "인사 및 급여 관리", desc: "영수증 OCR 및 자동 3년경과 파기", icon: <IconHR /> },
  { id: "finance", title: "스마트 회계 & 자금", desc: "감가상각 정률법 대사 및 전표 자동 적재", icon: <IconFinance /> },
  { id: "production", title: "생산 & 다단계 BOM", desc: "원자재 소요량 계산 및 물리 재고 연동", icon: <IconBOM /> },
  { id: "scm", title: "SCM 물류 및 출하", desc: "오프라인 PWA 검수 및 서버 충돌 방어", icon: <IconSCM /> },
  { id: "ai", title: "AI RAG 실무 비서", desc: "SWIFT 57 파싱 및 ReDoS 정규식 방어", icon: <IconAI /> },
  { id: "approval", title: "전자결재 통합", desc: "직급 가중치 보정 및 타임아웃 권한 이양", icon: <IconApproval /> },
];

const POSITIONS = [
  { explodeX: -400, explodeY: -300, alignX: -320, alignY: -120 }, // HR
  { explodeX: 0,    explodeY: -400, alignX: 0,    alignY: -120 }, // Finance
  { explodeX: 400,  explodeY: -300, alignX: 320,  alignY: -120 }, // Production
  { explodeX: -400, explodeY: 300,  alignX: -320, alignY: 120 },  // SCM
  { explodeX: 0,    explodeY: 400,  alignX: 0,    alignY: 120 },  // AI
  { explodeX: 400,  explodeY: 300,  alignX: 320,  alignY: 120 },  // Approval
];

// React Hook Rule 방어를 위한 개별 카드 컴포넌트 분리
function ModuleCard({
  mod,
  index,
  progress,
  setSelectedId
}: {
  mod: typeof MODULES[0];
  index: number;
  progress: MotionValue<number>;
  setSelectedId: (id: string) => void;
}) {
  const pos = POSITIONS[index];
  
  const x = useTransform(progress, 
    [0.15, 0.25, 0.5, 0.714, 0.857, 0.971], 
    [0, pos.explodeX, pos.explodeX, pos.alignX, 0, 0]
  );
  const y = useTransform(progress, 
    [0.15, 0.25, 0.5, 0.714, 0.857, 0.971], 
    [0, pos.explodeY, pos.explodeY, pos.alignY, 0, 0]
  );
  
  const opacity = useTransform(progress, 
    [0, 0.14, 0.15, 0.2, 0.857, 0.971, 0.98, 1], 
    [0, 0, 0, 1, 1, 0, 0, 0]
  );
  const scale = useTransform(progress, [0.15, 0.25, 0.857, 0.971], [0.5, 1, 1, 0]);
  
  const rotateZ = useTransform(progress, 
    [0.714, 0.857, 0.971], 
    [0, 360 * (index % 2 === 0 ? 1 : -1), 1080 * (index % 2 === 0 ? 1 : -1)]
  );
  const rotateX = useTransform(progress, [0.857, 0.971], [0, 180 * (index % 3 + 1)]);
  const rotateY = useTransform(progress, [0.857, 0.971], [0, -180 * (index % 2 + 1)]);

  return (
    <motion.div
      layoutId={mod.id}
      className="absolute w-[280px] h-[220px] bg-gray-800/80 border border-gray-600 rounded-2xl p-6 flex flex-col justify-between cursor-pointer hover:bg-gray-700/80 transition-colors pointer-events-auto will-change-transform will-change-opacity shadow-lg"
      style={{ x, y, opacity, scale, rotateZ, rotateX, rotateY }}
      onClick={() => setSelectedId(mod.id)}
    >
      <div>
        {mod.icon && <div className="mb-2">{mod.icon}</div>}
        <h3 className="text-xl font-bold text-white mb-2">{mod.title}</h3>
        <div className="w-10 h-1 bg-blue-500 rounded-full mb-3"></div>
      </div>
      <p className="text-sm text-gray-300 leading-relaxed font-light">{mod.desc}</p>
    </motion.div>
  );
}

export default function LandingPage() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  // Scene 1: Zoom-in (0 ~ 0.15)
  const scene1Scale = useTransform(scrollYProgress, [0, 0.15], [1, 2.5]);
  const scene1Opacity = useTransform(scrollYProgress, [0, 0.1, 0.15, 1], [1, 1, 0, 0]);

  // Scene 2: Core Text (0.1 ~ 0.25)
  const coreOpacity = useTransform(scrollYProgress, [0.1, 0.15, 0.25, 0.26, 1], [0, 1, 0, 0, 0]);

  // CTA (0.8 ~ 1.0)
  const ctaOpacity = useTransform(scrollYProgress, [0.75, 0.8, 0.95, 1], [0, 0, 1, 1]);
  const ctaScale = useTransform(scrollYProgress, [0.8, 0.95], [0.8, 1]);
  const maskOpacity = useTransform(scrollYProgress, [0.8, 0.95], [0, 1]);

  return (
    <div ref={containerRef} className="relative w-full bg-gray-900 text-white font-sans overflow-x-clip" style={{ height: '700vh' }}>
      <div className="fixed top-0 left-0 z-[9999] bg-green-600 text-white px-4 py-2 font-bold shadow-lg rounded-br-lg opacity-80">
        DEBUG: Page is rendering successfully
      </div>
      
      <div className="sticky top-0 w-full h-screen overflow-hidden flex items-center justify-center">
        <div className="digital-space-bg absolute inset-0 z-0" />
        {/* Scene 1: Zoom In */}
        <motion.div 
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10"
          style={{ scale: scene1Scale, opacity: scene1Opacity }}
        >
          <h1 className="mt-12 text-5xl md:text-7xl font-black tracking-tighter text-white drop-shadow-lg whitespace-nowrap">
            물류부터 생산까지, 단 하나의 스크롤로.
          </h1>
        </motion.div>

        {/* Scene 2: Core Platform Text */}
        <motion.div 
          className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-20"
          style={{ opacity: coreOpacity }}
        >
          <div className="text-center">
            <h2 className="text-6xl font-black text-white mb-6 drop-shadow-md">
              COBIL-ONE 핵심 플랫폼
            </h2>
          </div>
        </motion.div>

        {/* Scene 3: Module Cards Spiraling */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 perspective-[2000px]">
          {MODULES.map((mod, i) => (
            <ModuleCard 
              key={mod.id}
              mod={mod}
              index={i}
              progress={scrollYProgress}
              setSelectedId={setSelectedId} 
            />
          ))}
        </div>

        {/* 사건의 지평선 (Event Horizon) 정적 암전 마스크 */}
        <motion.div 
          className="pointer-events-none absolute inset-0 z-30"
          style={{ 
            opacity: maskOpacity, 
            background: 'radial-gradient(circle at center, black 0%, transparent 60%)' 
          }}
        />

        {/* Scene 5: Blackhole Vortex */}
        <motion.div 
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          style={{ opacity: maskOpacity }}
        >
          <div className="vortex-container">
            <svg viewBox="0 0 500 500" className="vortex-svg">
              <defs>
                <radialGradient id="vortexGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#000000" />
                  <stop offset="40%" stopColor="#032b45" />
                  <stop offset="80%" stopColor="#00f2fe" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                </radialGradient>
                <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#00f2fe" />
                  <stop offset="100%" stopColor="#4facfe" />
                </linearGradient>
              </defs>
              <circle cx="250" cy="250" r="200" fill="url(#vortexGlow)" />
              <g className="spinning-rings" stroke="url(#ringGrad)" fill="none" strokeWidth="2" opacity="0.6">
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(0 250 250)" />
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(30 250 250)" />
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(60 250 250)" />
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(90 250 250)" />
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(120 250 250)" />
                <ellipse cx="250" cy="250" rx="180" ry="60" transform="rotate(150 250 250)" />
              </g>
            </svg>
          </div>
        </motion.div>

        {/* Scene 4: CTA Button */}
        <motion.div
          className="absolute flex flex-col items-center justify-center z-40"
          style={{ opacity: ctaOpacity, scale: ctaScale }}
        >
          <h2 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400 mb-8 tracking-tight drop-shadow-sm">
            한계를 뛰어넘는 비즈니스.
          </h2>
          <Link href="/login">
            <button className="px-10 py-5 bg-white text-gray-900 font-bold rounded-full text-xl hover:scale-105 transition-transform shadow-[0_0_50px_rgba(255,255,255,0.4)] pointer-events-auto">
              지금 COBIL-ONE과 함께 시작하세요
            </button>
          </Link>
        </motion.div>

        {/* Interactive Click Modal (AnimatePresence) */}
        <AnimatePresence>
          {selectedId && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 pointer-events-auto"
              onClick={() => setSelectedId(null)}
            >
              {MODULES.filter(m => m.id === selectedId).map(mod => (
                <motion.div
                  key={`modal-${mod.id}`}
                  layoutId={mod.id}
                  className="w-full max-w-2xl bg-gray-800 border border-gray-600 rounded-3xl p-10 flex flex-col justify-between shadow-2xl overflow-hidden relative"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
                  
                  <div>
                    <h2 className="text-4xl font-black text-white mb-4">{mod.title}</h2>
                    <div className="w-20 h-1 bg-blue-500 rounded-full mb-8"></div>
                    <p className="text-lg text-gray-300 leading-relaxed">{mod.desc}</p>
                    
                    <div className="mt-8 space-y-4">
                      <div className="flex items-center gap-3 text-gray-400">
                        <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
                        <span>실시간 무결성 보장 및 데이터 보호 알고리즘 작동</span>
                      </div>
                      <div className="flex items-center gap-3 text-gray-400">
                        <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7"></path></svg>
                        <span>VRAM 최적화 및 60fps 하드웨어 가속 지원</span>
                      </div>
                    </div>
                  </div>
                  
                  <button 
                    className="mt-12 self-end px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-xl transition-colors"
                    onClick={() => setSelectedId(null)}
                  >
                    닫기
                  </button>
                </motion.div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        
      </div>
    </div>
  );
}
