'use client';

import React, { useRef, useState, useCallback, ReactNode } from 'react';

interface ResizableTableHeadProps {
  id: string;
  width?: number;
  minWidth?: number;
  onResize: (id: string, newWidth: number) => void;
  children: ReactNode;
  className?: string;
}

export default function ResizableTableHead({
  id,
  width,
  minWidth = 60,
  onResize,
  children,
  className = '',
}: ResizableTableHeadProps) {
  const [isResizing, setIsResizing] = useState(false);
  const startXRef = useRef<number>(0);
  const startWidthRef = useRef<number>(0);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizing(true);
      startXRef.current = e.clientX;
      startWidthRef.current = width || 120;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startXRef.current;
        const nextWidth = Math.max(minWidth, startWidthRef.current + deltaX);
        onResize(id, nextWidth);
      };

      const handleMouseUp = () => {
        setIsResizing(false);
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [id, minWidth, onResize, width]
  );

  return (
    <th
      style={{ width: width ? `${width}px` : undefined }}
      className={`relative select-none text-left font-semibold text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wider p-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 ${className}`}
    >
      <div className="flex items-center justify-between pr-2 overflow-hidden text-ellipsis whitespace-nowrap">
        {children}
      </div>

      {/* 리사이즈 드래그 핸들러 */}
      <div
        onMouseDown={handleMouseDown}
        className={`absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-blue-500/50 transition-colors ${
          isResizing ? 'bg-blue-600 w-1' : ''
        }`}
      />
    </th>
  );
}
