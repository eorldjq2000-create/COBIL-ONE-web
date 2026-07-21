"use client";

import React, { useState, useEffect, useRef } from 'react';

interface SmoothScrollContainerProps {
  children: React.ReactNode[];
}

export const SmoothScrollContainer: React.FC<SmoothScrollContainerProps> = ({ children }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // 랜딩 페이지에서만 body overflow를 hidden으로 강제 (타 페이지 스크롤 방지용)
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const container = containerRef.current;
    if (!container) return;

    // 관찰자(Observer)를 통해 현재 뷰포트에 '스르륵' 들어온 섹션 감지
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const index = Number(entry.target.getAttribute('data-index'));
            if (!isNaN(index)) setActiveIndex(index);
          }
        });
      },
      {
        root: container,
        threshold: 0.6, // 화면의 60% 이상 들어왔을 때 활성화
      }
    );

    const sections = container.querySelectorAll('.smooth-section');
    sections.forEach((section) => observer.observe(section));

    return () => {
      observer.disconnect();
      document.body.style.overflow = originalOverflow;
    };
  }, [children]);

  // 도트 클릭 시 부드럽게 해당 위치로 이동
  const scrollToSection = (index: number) => {
    if (!containerRef.current) return;
    const targetSection = containerRef.current.children[index] as HTMLElement;
    if (targetSection) {
      targetSection.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="relative w-full h-screen overflow-hidden bg-black">
      {/* 100% 네이티브 부드러운 스크롤 컨테이너 */}
      <div ref={containerRef} className="smooth-scroll-container">
        {children.map((child, index) => (
          <div key={index} data-index={index} className="smooth-section relative">
            {child}
          </div>
        ))}
      </div>

      {/* 우측 인디케이터 도트 */}
      <div className="fixed right-6 top-1/2 -translate-y-1/2 z-50 flex flex-col gap-3">
        {children.map((_, index) => (
          <button
            key={index}
            onClick={() => scrollToSection(index)}
            aria-label={`Go to section ${index + 1}`}
            className={`w-2.5 h-2.5 rounded-full transition-all duration-500 ease-out ${
              activeIndex === index
                ? 'bg-white scale-125 shadow-[0_0_12px_rgba(255,255,255,0.9)]'
                : 'bg-white/30 hover:bg-white/60'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
