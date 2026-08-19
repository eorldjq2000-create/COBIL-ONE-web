"use client";

import React, { createContext, useContext, useState, ReactNode } from "react";
import InteractiveGuideTour, { TourStep } from "@/components/common/InteractiveGuideTour";
import SlideOverManualDrawer, { ManualModuleKey } from "@/components/common/SlideOverManualDrawer";

interface GuideTourContextType {
  startTour: (steps: TourStep[]) => void;
  closeTour: () => void;
  openManual: (moduleKey?: ManualModuleKey) => void;
  closeManual: () => void;
}

const GuideTourContext = createContext<GuideTourContextType | null>(null);

export function GuideTourProvider({ children }: { children: ReactNode }) {
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourSteps, setTourSteps] = useState<TourStep[]>([]);
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [manualModule, setManualModule] = useState<ManualModuleKey>("dashboard");

  const startTour = (steps: TourStep[]) => {
    setTourSteps(steps);
    setIsTourOpen(true);
  };

  const closeTour = () => {
    setIsTourOpen(false);
  };

  const openManual = (moduleKey: ManualModuleKey = "dashboard") => {
    setManualModule(moduleKey);
    setIsManualOpen(true);
  };

  const closeManual = () => {
    setIsManualOpen(false);
  };

  return (
    <GuideTourContext.Provider
      value={{
        startTour,
        closeTour,
        openManual,
        closeManual,
      }}
    >
      {children}

      {/* 전역 가이드 투어 오버레이 */}
      <InteractiveGuideTour
        isOpen={isTourOpen}
        onClose={closeTour}
        steps={tourSteps}
        onOpenManual={openManual}
      />

      {/* 전역 슬라이드오버 매뉴얼 드로어 */}
      <SlideOverManualDrawer
        isOpen={isManualOpen}
        onClose={closeManual}
        initialModule={manualModule}
      />
    </GuideTourContext.Provider>
  );
}

export function useGuideTour() {
  const ctx = useContext(GuideTourContext);
  if (!ctx) {
    throw new Error("useGuideTour must be used within a GuideTourProvider");
  }
  return ctx;
}
