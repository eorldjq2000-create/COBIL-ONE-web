'use client';

import React, { useRef } from 'react';

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlightSize?: number;
  className?: string;
  children: React.ReactNode;
}

export function SpotlightCard({
  spotlightSize = 240,
  className = '',
  children,
  style,
  onPointerMove,
  ...props
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const x = Math.round(e.clientX - rect.left);
      const y = Math.round(e.clientY - rect.top);
      el.style.setProperty('--spot-x', `${x}px`);
      el.style.setProperty('--spot-y', `${y}px`);
    }
    if (onPointerMove) {
      onPointerMove(e);
    }
  };

  const combinedStyle: React.CSSProperties = {
    ...style,
    ['--size' as any]: `${spotlightSize}px`,
  };

  return (
    <div
      ref={cardRef}
      className={`spotlight-card ${className}`.trim()}
      style={combinedStyle}
      onPointerMove={handlePointerMove}
      {...props}
    >
      {children}
    </div>
  );
}

export default SpotlightCard;
