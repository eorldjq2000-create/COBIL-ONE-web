"use client";

import React, { useState, useEffect, useRef } from 'react';

interface SnapScrollContainerProps {
  children: React.ReactNode[];
}

export const SnapScrollContainer: React.FC<SnapScrollContainerProps> = ({ children }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const isAnimating = useRef(false);
  const accumulator = useRef(0);
  const THRESHOLD = 80; // 쫀득하면서도 부드럽게 넘어가는 최적의 스크롤 저항값

  useEffect(() => {
    // 랜딩 페이지 전용 전역 스크롤 숨김 (대시보드와 충돌 방지)
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (isAnimating.current) return;

      accumulator.current += e.deltaY;

      if (Math.abs(accumulator.current) >= THRESHOLD) {
        if (accumulator.current > 0 && currentIndex < children.length - 1) {
          // 아래로 스크롤
          isAnimating.current = true;
          setCurrentIndex((prev) => prev + 1);
        } else if (accumulator.current < 0 && currentIndex > 0) {
          // 위로 스크롤
          isAnimating.current = true;
          setCurrentIndex((prev) => prev - 1);
        }
        accumulator.current = 0;

        // 슬라이드 전환 후 1초간 연타 방지 쿨타임
        setTimeout(() => {
          isAnimating.current = false;
        }, 1000);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', handleWheel);
      document.body.style.overflow = originalOverflow;
    };
  }, [currentIndex, children.length]);

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      {/* 화면 전체 슬라이더 컨테이너 */}
      <div
        className="w-full h-full transition-transform duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{ transform: `translateY(-${currentIndex * 100}vh)` }}
      >
        {children.map((child, index) => (
          <section key={index} className="w-full h-screen relative flex-shrink-0">
            {child}
          </section>
        ))}
      </div>

      {/* 우측 인디케이터 도트 */}
      <div className="fixed right-6 top-1/2 -translate-y-1/2 z-50 flex flex-col gap-3">
        {children.map((_, index) => (
          <button
            key={index}
            onClick={() => {
              if (!isAnimating.current) {
                isAnimating.current = true;
                setCurrentIndex(index);
                setTimeout(() => { isAnimating.current = false; }, 1000);
              }
            }}
            className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${
              currentIndex === index
                ? 'bg-white scale-125 shadow-[0_0_10px_rgba(255,255,255,0.8)]'
                : 'bg-white/30 hover:bg-white/60'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
