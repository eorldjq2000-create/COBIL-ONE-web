"use client";

import React from 'react';
import Link from 'next/link';
import { AnimatedHeading } from './AnimatedHeading';
import { FadeIn } from './FadeIn';

export default function HeroSection() {
  return (
    <div className="relative min-h-screen text-white bg-black font-sans flex flex-col overflow-hidden select-none">
      
      {/* 1. 무가공 풀스크린 배경 비디오 (어두운 레이어 없음) */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 w-full h-full object-cover z-0"
        src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260403_050628_c4e32401-fab4-4a27-b7a8-6e9291cd5959.mp4"
      />

      {/* 2. 상단 네비게이션 바 */}
      <header className="relative z-10 px-6 md:px-12 lg:px-16 pt-6">
        <nav className="liquid-glass rounded-xl px-4 py-2 flex items-center justify-between">
          {/* 좌측 로고 */}
          <div className="text-2xl font-semibold tracking-tight">
            VEX
          </div>

          {/* 중앙 네비게이션 링크 */}
          <div className="hidden md:flex items-center gap-8 text-sm">
            {['Story', 'Investing', 'Building', 'Advisory'].map((link) => (
              <a key={link} href="#" className="hover:text-gray-300 transition-colors duration-200">
                {link}
              </a>
            ))}
          </div>

          {/* 우측 버튼 */}
          <Link href="/login">
            <button className="bg-white text-black px-6 py-2 rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors duration-200">
              Start a Chat
            </button>
          </Link>
        </nav>
      </header>

      {/* 3. 하단 히어로 컨텐츠 영역 */}
      <main className="relative z-10 flex-1 flex flex-col justify-end px-6 md:px-12 lg:px-16 pb-12 lg:pb-16">
        <div className="lg:grid lg:grid-cols-2 lg:items-end w-full gap-8">
          
          {/* 좌측 메인 텍스트 및 버튼 */}
          <div className="flex flex-col items-start">
            {/* 시네마틱 한 글자씩 등장하는 타이틀 */}
            <div className="mb-4" style={{ letterSpacing: '-0.04em' }}>
              <AnimatedHeading text={"Shaping tomorrow\nwith vision and action."} className="text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-normal" />
            </div>

            {/* 서브 타이틀 (800ms 지연) */}
            <FadeIn delay={800} duration={1000}>
              <p className="text-base md:text-lg text-gray-300 mb-5 max-w-xl">
                We back visionaries and craft ventures that define what comes next.
              </p>
            </FadeIn>

            {/* 액션 버튼 그룹 (1200ms 지연) */}
            <FadeIn delay={1200} duration={1000}>
              <div className="flex flex-wrap gap-4">
                <Link href="/login">
                  <button className="bg-white text-black px-8 py-3 rounded-lg font-medium hover:bg-gray-100 transition-colors duration-200">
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

          {/* 우측 하단 태그 (1400ms 지연) */}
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
  );
}
