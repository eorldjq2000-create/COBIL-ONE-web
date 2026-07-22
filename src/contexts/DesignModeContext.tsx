"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

export type DesignMode = "liquid-glass" | "classic-desktop";

interface DesignModeContextType {
  designMode: DesignMode;
  setDesignMode: (mode: DesignMode) => void;
  toggleDesignMode: () => void;
  isMobileDevice: boolean;
  isLiquidGlassActive: boolean;
  mounted: boolean;
}

const DesignModeContext = createContext<DesignModeContextType | undefined>(undefined);

export function DesignModeProvider({ children }: { children: React.ReactNode }) {
  const [designMode, setDesignModeState] = useState<DesignMode>("classic-desktop");
  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    // SSR Hydration Mismatch 방지: 클라이언트 마운트 후 감지
    setMounted(true);

    const checkMobile = () => {
      const isMobile = window.innerWidth < 768;
      setIsMobileDevice(isMobile);

      const savedMode = localStorage.getItem("cobil_design_mode") as DesignMode | null;
      if (savedMode) {
        setDesignModeState(savedMode);
      } else if (isMobile) {
        // 모바일 기기일 때는 기본적으로 Liquid Glass 모드로 자동 설정
        setDesignModeState("liquid-glass");
      }
    };

    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  const setDesignMode = (mode: DesignMode) => {
    setDesignModeState(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("cobil_design_mode", mode);
      document.documentElement.classList.remove("liquid-glass", "classic-desktop");
      document.documentElement.classList.add(mode);
    }
  };

  useEffect(() => {
    if (mounted) {
      document.documentElement.classList.remove("liquid-glass", "classic-desktop");
      document.documentElement.classList.add(designMode);
    }
  }, [designMode, mounted]);

  const toggleDesignMode = () => {
    const nextMode: DesignMode = designMode === "liquid-glass" ? "classic-desktop" : "liquid-glass";
    setDesignMode(nextMode);
  };

  // 모바일이거나 사용자가 Liquid Glass 모드를 선택한 경우 활성화
  const isLiquidGlassActive = mounted && (designMode === "liquid-glass" || (isMobileDevice && designMode !== "classic-desktop"));

  return (
    <DesignModeContext.Provider
      value={{
        designMode,
        setDesignMode,
        toggleDesignMode,
        isMobileDevice,
        isLiquidGlassActive,
        mounted,
      }}
    >
      {children}
    </DesignModeContext.Provider>
  );
}

export function useDesignMode() {
  const context = useContext(DesignModeContext);
  if (!context) {
    throw new Error("useDesignMode must be used within a DesignModeProvider");
  }
  return context;
}
