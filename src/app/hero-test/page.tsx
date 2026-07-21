"use client";

import React from 'react';
import { SmoothScrollContainer } from '@/components/landing/SmoothScrollContainer';
import { AnimatedHeading } from '@/components/landing/AnimatedHeading';
import { FadeIn } from '@/components/landing/FadeIn';

export default function HeroTestPage() {
  return (
    <SmoothScrollContainer>
      
      {/* [1장: VEX 스타일 히어로 섹션] */}
      <div className="relative w-full h-full text-white bg-black font-sans flex flex-col justify-between overflow-hidden select-none">
        
        {/* 원본 풀스크린 비디오 */}
        <video
          autoPlay
          loop
          muted
          playsInline
          className="absolute inset-0 w-full h-full object-cover z-0"
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260403_050628_c4e32401-fab4-4a27-b7a8-6e9291cd5959.mp4"
        />

        {/* 상단 내비바 */}
        <header className="relative z-10 px-6 md:px-12 lg:px-16 pt-6">
          <nav className="liquid-glass rounded-xl px-4 py-2 flex items-center justify-between">
            <div className="text-2xl font-semibold tracking-tight">VEX</div>
            <div className="hidden md:flex items-center gap-8 text-sm">
              {['Story', 'Investing', 'Building', 'Advisory'].map((link) => (
                <a key={link} href="#" className="hover:text-gray-300 transition-colors">{link}</a>
              ))}
            </div>
            <button className="bg-white text-black px-6 py-2 rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors">
              Start a Chat
            </button>
          </nav>
        </header>

        {/* 하단 타이틀 & 설명 */}
        <main className="relative z-10 flex-1 flex flex-col justify-end px-6 md:px-12 lg:px-16 pb-12 lg:pb-16">
          <div className="lg:grid lg:grid-cols-2 lg:items-end w-full gap-8">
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
                  <button className="bg-white text-black px-8 py-3 rounded-lg font-medium hover:bg-gray-100 transition-colors">
                    Start a Chat
                  </button>
                  <button className="liquid-glass border border-white/20 text-white px-8 py-3 rounded-lg font-medium hover:bg-white hover:text-black transition-colors duration-300">
                    Explore Now
                  </button>
                </div>
              </FadeIn>
            </div>

            <div className="flex items-end justify-start lg:justify-end mt-6 lg:mt-0">
              <FadeIn delay={1400} duration={1000}>
                <div className="liquid-glass border border-white/20 px-6 py-3 rounded-xl">
                  <span className="text-lg md:text-xl lg:text-2xl font-light tracking-wide whitespace-nowrap">
                    Investing. Building. Advisory.
                  </span>
                </div>
              </FadeIn>
            </div>
          </div>
        </main>
      </div>

      {/* [2장: 예시 플레이스홀더 섹션] */}
      <div className="relative w-full h-full bg-[#0a0a0c] flex items-center justify-center text-white">
        <div className="text-center px-6">
          <span className="text-gray-400 text-sm font-semibold tracking-widest uppercase mb-4 block">02 / NEXT SECTION</span>
          <h2 className="text-4xl md:text-6xl font-light mb-6">Seamless Experience</h2>
          <p className="text-gray-400 max-w-lg mx-auto font-light">
            이제 뚝뚝 끊기지 않고 트랙패드나 마우스 휠을 굴렸을 때 자석처럼 스르륵 부드럽게 끌려오듯 안착합니다.
          </p>
        </div>
      </div>

      {/* [3장: 예시 플레이스홀더 섹션] */}
      <div className="relative w-full h-full bg-[#000000] flex items-center justify-center text-white">
        <div className="text-center px-6">
          <span className="text-gray-400 text-sm font-semibold tracking-widest uppercase mb-4 block">03 / COBILONE SCM</span>
          <h2 className="text-4xl md:text-6xl font-light mb-6">Integrated Platform</h2>
        </div>
      </div>

    </SmoothScrollContainer>
  );
}
