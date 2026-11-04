"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * UI-UX-PRO-MAX Skill: Glassmorphism + Modern Dark
 * 음성인식 오류로 추정되는 '구글 스위치' -> '토글 스위치'의 프리미엄 유리재질 버전입니다.
 */
export function GlassSwitch({
  checked = false,
  onChange,
  className,
}: {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  className?: string;
}) {
  const [isOn, setIsOn] = useState(checked);

  const toggle = () => {
    setIsOn(!isOn);
    if (onChange) onChange(!isOn);
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={toggle}
      className={cn(
        // 베이스: 유리재질 컨테이너
        "relative inline-flex h-7 w-14 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:ring-offset-2 focus:ring-offset-black",
        // 상태별 배경 (유리재질 오버레이)
        isOn
          ? "bg-blue-500/80 shadow-[0_0_15px_rgba(59,130,246,0.5)]" // 켜짐: 블루 글로우
          : "bg-white dark:bg-neutral-950/10 backdrop-blur-md shadow-[inset_0_1px_2px_rgba(255,255,255,0.1)] border-white/20", // 꺼짐: 투명 프로스티드 글래스
        className
      )}
    >
      {/* 토글 손잡이 (Thumb) */}
      <span
        className={cn(
          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white dark:bg-neutral-950 shadow-lg ring-0 transition-transform duration-300 ease-in-out",
          isOn ? "translate-x-7" : "translate-x-1"
        )}
      >
        {/* 내부 반사광 효과 (Neumorphism 느낌) */}
        <span
          className={cn(
            "absolute inset-0 rounded-full opacity-0 transition-opacity duration-300",
            isOn ? "opacity-100 shadow-[inset_-2px_-2px_4px_rgba(0,0,0,0.1)]" : ""
          )}
        />
      </span>
    </button>
  );
}
