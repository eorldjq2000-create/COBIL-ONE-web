"use client";

import React, { useState, useRef, useEffect } from "react";
import { HelpCircle } from "lucide-react";

interface HelpTooltipProps {
  text: string;
  title?: string;
  position?: "top" | "bottom" | "left" | "right";
  className?: string;
  iconSize?: number;
}

export default function HelpTooltip({
  text,
  title,
  position = "top",
  className = "",
  iconSize = 14,
}: HelpTooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // 모바일 터치 외부 클릭 시 툴팁 닫기
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, []);

  const getPositionClasses = () => {
    switch (position) {
      case "bottom":
        return "top-full mt-2 left-1/2 -translate-x-1/2";
      case "left":
        return "right-full mr-2 top-1/2 -translate-y-1/2";
      case "right":
        return "left-full ml-2 top-1/2 -translate-y-1/2";
      case "top":
      default:
        return "bottom-full mb-2 left-1/2 -translate-x-1/2";
    }
  };

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center align-middle ${className}`}
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        aria-label="도움말 보기"
        className="text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-400 focus:outline-none transition-colors p-0.5 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800"
      >
        <HelpCircle style={{ width: iconSize, height: iconSize }} />
      </button>

      {isOpen && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute z-50 w-60 max-w-xs p-3 bg-neutral-900/95 dark:bg-neutral-800/95 text-white text-xs rounded-2xl shadow-xl backdrop-blur-md border border-neutral-700/50 pointer-events-auto animate-in fade-in zoom-in-95 duration-150 ${getPositionClasses()}`}
        >
          {title && (
            <div className="font-bold text-amber-300 dark:text-amber-400 mb-1 flex items-center gap-1">
              <span>💡</span>
              <span>{title}</span>
            </div>
          )}
          <p className="text-neutral-200 leading-relaxed font-normal whitespace-pre-line text-[11px]">
            {text}
          </p>
        </div>
      )}
    </div>
  );
}
