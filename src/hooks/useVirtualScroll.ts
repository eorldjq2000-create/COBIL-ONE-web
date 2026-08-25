'use client';

import { useState, useCallback, useMemo } from 'react';

export interface UseVirtualScrollOptions {
  totalItems: number;
  itemHeight: number;
  containerHeight: number;
  overscan?: number; // 화면 위아래 버퍼 개수 (기본 8개로 확장하여 안전 여백 확보)
}

export interface VirtualScrollResult {
  virtualItems: { index: number; offsetTop: number }[];
  totalHeight: number;
  startIndex: number;
  endIndex: number;
  onScroll: (scrollTop: number) => void;
}

export function calculateVirtualWindow(
  scrollTop: number,
  totalItems: number,
  itemHeight: number,
  containerHeight: number,
  overscan = 8
) {
  if (totalItems === 0 || containerHeight === 0 || itemHeight === 0) {
    return { startIndex: 0, endIndex: 0, totalHeight: 0, items: [] };
  }

  const totalHeight = totalItems * itemHeight;
  const calculatedStart = Math.floor(scrollTop / itemHeight);
  const visibleCount = Math.ceil(containerHeight / itemHeight);

  const start = Math.max(0, calculatedStart - overscan);
  const end = Math.min(totalItems, calculatedStart + visibleCount + overscan);

  const items: { index: number; offsetTop: number }[] = [];
  for (let i = start; i < end; i++) {
    items.push({
      index: i,
      offsetTop: i * itemHeight,
    });
  }

  return {
    startIndex: start,
    endIndex: end,
    totalHeight,
    items,
  };
}

export function useVirtualScroll({
  totalItems,
  itemHeight,
  containerHeight,
  overscan = 8,
}: UseVirtualScrollOptions): VirtualScrollResult {
  const [scrollTop, setScrollTop] = useState(0);

  const onScroll = useCallback((newScrollTop: number) => {
    setScrollTop(newScrollTop);
  }, []);

  const windowResult = useMemo(() => {
    return calculateVirtualWindow(
      scrollTop,
      totalItems,
      itemHeight,
      containerHeight,
      overscan
    );
  }, [scrollTop, totalItems, itemHeight, containerHeight, overscan]);

  return {
    virtualItems: windowResult.items,
    totalHeight: windowResult.totalHeight,
    startIndex: windowResult.startIndex,
    endIndex: windowResult.endIndex,
    onScroll,
  };
}
