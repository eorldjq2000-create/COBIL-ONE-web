import { useEffect, useRef, useState } from 'react';
import { getSwipeSensitivityPx } from '@/utils/swipeSensitivity';

export function useDrawerSwipe(isOpen: boolean, setIsOpen: (open: boolean) => void) {
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const [sensitivity, setSensitivity] = useState<number>(60);
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  useEffect(() => {
    const loadSensitivity = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("swipe_sensitivity") || "medium";
        setSensitivity(getSwipeSensitivityPx(saved));
      }
    };
    loadSensitivity();
    window.addEventListener("swipeSensitivityChanged", loadSensitivity);
    return () => window.removeEventListener("swipeSensitivityChanged", loadSensitivity);
  }, []);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) {
      touchStartX.current = touch.clientX;
      touchStartY.current = touch.clientY;
      setDragOffset(0);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    const diffX = touch.clientX - touchStartX.current;
    const diffY = touch.clientY - touchStartY.current;

    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (!isOpen) {
        const offset = Math.max(-384, Math.min(0, diffX));
        setDragOffset(offset);
      } else {
        const offset = Math.max(0, Math.min(384, diffX));
        setDragOffset(offset);
      }
    }
  };

  const handleEdgeTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStartX.current;
      const diffY = touch.clientY - touchStartY.current;
      if (Math.abs(diffX) > Math.abs(diffY) && diffX < -sensitivity) {
        setIsOpen(true);
      }
    }
    setDragOffset(null);
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStartX.current;
      const diffY = touch.clientY - touchStartY.current;
      if (Math.abs(diffX) > Math.abs(diffY) && diffX > sensitivity) {
        setIsOpen(false);
      }
    }
    setDragOffset(null);
  };

  const isDragging = dragOffset !== null && dragOffset !== undefined;
  let transformStyle: React.CSSProperties = {};
  if (isDragging) {
    transformStyle = !isOpen
      ? { transform: `translateX(calc(100% + ${dragOffset}px))`, transition: 'none' }
      : { transform: `translateX(${dragOffset}px)`, transition: 'none' };
  }

  return {
    isDragging,
    transformStyle,
    handleTouchStart,
    handleTouchMove,
    handleEdgeTouchEnd,
    handleDrawerTouchEnd,
  };
}
