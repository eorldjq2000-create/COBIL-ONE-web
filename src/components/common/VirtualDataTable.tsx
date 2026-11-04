'use client';

import React, { useRef, ReactNode, UIEvent } from 'react';
import { useVirtualScroll } from '@/hooks/useVirtualScroll';

interface VirtualDataTableProps<T> {
  items: T[];
  itemHeight?: number;
  containerHeight?: number;
  renderHeader: () => ReactNode;
  renderRow: (item: T, index: number) => ReactNode;
  emptyMessage?: string;
}

export default function VirtualDataTable<T>({
  items,
  itemHeight = 44,
  containerHeight = 500,
  renderHeader,
  renderRow,
  emptyMessage = '데이터가 없습니다.',
}: VirtualDataTableProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { virtualItems, totalHeight, onScroll } = useVirtualScroll({
    totalItems: items.length,
    itemHeight,
    containerHeight,
    overscan: 6,
  });

  const handleScroll = (e: UIEvent<HTMLDivElement>) => {
    onScroll(e.currentTarget.scrollTop);
  };

  if (items.length === 0) {
    return (
      <div className="w-full border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
        <div className="overflow-x-auto"><table className="w-full">{renderHeader()}</table></div>
        <div className="p-12 text-center text-sm text-slate-400 dark:text-slate-500">
          {emptyMessage}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
      <div className="overflow-x-auto"><table className="w-full">{renderHeader()}</table></div>

      {/* 가상 스크롤 뷰포트 컨테이너 */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        style={{ height: `${containerHeight}px` }}
        className="w-full overflow-y-auto relative scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-800"
      >
        <div style={{ height: `${totalHeight}px`, position: 'relative', width: '100%' }}>
          {virtualItems.map(({ index, offsetTop }) => {
            const item = items[index];
            if (!item) return null;

            return (
              <div
                key={index}
                style={{
                  position: 'absolute',
                  top: `${offsetTop}px`,
                  left: 0,
                  right: 0,
                  height: `${itemHeight}px`,
                }}
                className="w-full"
              >
                {renderRow(item, index)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
