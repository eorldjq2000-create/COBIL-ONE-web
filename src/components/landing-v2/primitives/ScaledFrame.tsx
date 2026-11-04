'use client';

import React, { useEffect, useRef, useState } from 'react';

export function calculateScale(availableWidth: number, baseWidth = 896): number {
  if (availableWidth <= 0) return 1;
  return Math.min(1, availableWidth / baseWidth);
}

interface ScaledFrameProps {
  baseWidth?: number;
  className?: string;
  children: React.ReactNode;
}

export function ScaledFrame({
  baseWidth = 896,
  className = '',
  children,
}: ScaledFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [frameHeight, setFrameHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateScale = () => {
      const containerWidth = container.clientWidth;
      const nextScale = calculateScale(containerWidth, baseWidth);
      setScale(nextScale);
      if (innerRef.current) {
        setFrameHeight(Math.round(innerRef.current.offsetHeight * nextScale));
      }
    };

    updateScale();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateScale();
      });
      observer.observe(container);
      if (innerRef.current) {
        observer.observe(innerRef.current);
      }
      return () => observer.disconnect();
    }
  }, [baseWidth]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden ${className}`.trim()}
      style={{ height: frameHeight ? `${frameHeight}px` : undefined }}
    >
      <div
        ref={innerRef}
        style={{
          width: `${baseWidth}px`,
          transformOrigin: 'top left',
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default ScaledFrame;
