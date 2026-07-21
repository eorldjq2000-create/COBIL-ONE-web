"use client";

import React from 'react';
import Link from 'next/link';
import { SnapScrollContainer } from '@/components/landing/SnapScrollContainer';
import { AnimatedHeading } from '@/components/landing/AnimatedHeading';
import { FadeIn } from '@/components/landing/FadeIn';

export default function HeroTestPage() {
  return (
    <SnapScrollContainer>
      
      {/* [1장: 히어로 섹션] - 사진과 100% 동일한 구조 */}
      <div className="relative w-full h-full text-white bg-black font-sans flex flex-col justify-between overflow-hidden select-none">
        
        {/* 원본 고화질 배경 비디오 (어두운 레이어 0%) */}
        <video
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover z-0"
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260403_050628_c4e32401-fab4-4a27-b7a8-6e9291cd5959.mp4"
        />

        {/* 상단 네비게이션 바 */}
        <header className="relative z-10 px-6 md:px-12 lg:px-16 pt-6">
          <nav className="liquid-glass rounded-xl px-4 py-2 flex items-center justify-between">
            <div className="text-2xl font-semibold tracking-tight">
              VEX
            </div>

            <div className="hidden md:flex items-center gap-8 text-sm">
              {['Story', 'Investing', 'Building', 'Advisory'].map((link) => (
                <a key={link} href="#" className="hover:text-gray-300 transition-colors">
                  {link}
                </a>
              ))}
            </div>

            <Link href="/login">
              <button className="bg-white text-black px-6 py-2 rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors">
                Start a Chat
              </button>
            </Link>
          </nav>
        </header>

        {/* 하단 히어로 컨텐츠 */}
        <main className="relative z-10 flex-1 flex flex-col justify-end px-6 md:px-12 lg:px-16 pb-12 lg:pb-16">
          <div className="lg:grid lg:grid-cols-2 lg:items-end w-full gap-8">
            
            {/* 좌측 메인 텍스트 */}
            <div className="flex flex-col items-start">
              <div className="mb-4" style={{ letterSpacing: '-0.04em' }}>
                <AnimatedHeading text={"Shaping tomorrow\nwith vision and action."} className="text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-normal" />
              </div>

              <FadeIn delay={800} duration={1000}>
                <p className="text-base md:text-lg text-gray-300 mb-5 max-w-xl font-light">
                  We back visionaries and craft ventures that define what comes next.
                </p>
              </FadeIn>

              <FadeIn delay={1200} duration={1000}>
                <div className="flex flex-wrap gap-4">
                  <Link href="/login">
                    <button className="bg-white text-black px-8 py-3 rounded-lg font-medium hover:bg-gray-100 transition-colors">
                      Start a Chat
                    </button>
                  </Link>
                  <Link href="/login">
                    <button className="liquid-glass border border-white/20 text-white px-8 py-3 rounded-lg font-medium hover:bg-white hover:text-black transition-colors duration-300">
                      Explore Now
                    </button>
                  </Link>
                </div>
              </FadeIn>
            </div>

            {/* 우측 하단 Glass 태그 */}
            <div className="flex items-end justify-start lg:justify-end mt-6 lg:mt-0">
              <FadeIn delay={1400} duration={1000}>
                <div className="liquid-glass border border-white/20 px-6 py-3 rounded-xl">
                  <span className="text-lg md:text-xl lg:text-2xl font-light">
                    Investing. Building. Advisory.
                  </span>
                </div>
              </FadeIn>
            </div>

          </div>
        </main>
      </div>

      {/* [2장: 플레이스홀더 섹션] */}
      <div className="relative w-full h-full bg-[#08090a] flex items-center justify-center text-white">
        <div className="text-center px-6">
          <span className="text-cyan-400 text-sm font-semibold tracking-widest uppercase mb-4 block">Section 02</span>
          <h2 className="text-4xl md:text-6xl font-normal mb-6">Integrated SCM Platform</h2>
          <p className="text-gray-400 max-w-lg mx-auto font-light">
            스냅 스크롤이 정상적으로 동작하는 2번째 슬라이드 뼈대입니다.
          </p>
        </div>
      </div>

      {/* [3장: 플레이스홀더 섹션] */}
      <div className="relative w-full h-full bg-[#000000] flex items-center justify-center text-white">
        <div className="text-center px-6">
          <span className="text-purple-400 text-sm font-semibold tracking-widest uppercase mb-4 block">Section 03</span>
          <h2 className="text-4xl md:text-6xl font-normal mb-6">Autonomous Workflows</h2>
          <p className="text-gray-400 max-w-lg mx-auto font-light">
            3번째 슬라이드 영역입니다.
          </p>
        </div>
      </div>

    </SnapScrollContainer>
  );
}
