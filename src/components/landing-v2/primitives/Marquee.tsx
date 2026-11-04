'use client';

import React from 'react';

interface MarqueeProps {
  children: React.ReactNode;
  className?: string;
  speedSec?: number;
}

export function Marquee({
  children,
  className = '',
  speedSec = 22,
}: MarqueeProps) {
  return (
    <div
      className={`landing-marquee-container relative w-full overflow-hidden flex items-center select-none ${className}`.trim()}
      role="region"
      aria-label="ticker"
    >
      <div
        className="landing-marquee-track flex shrink-0 items-center gap-8 min-w-full"
        style={{ animationDuration: `${speedSec}s` }}
      >
        {children}
      </div>
      <div
        className="landing-marquee-track flex shrink-0 items-center gap-8 min-w-full"
        aria-hidden="true"
        style={{ animationDuration: `${speedSec}s` }}
      >
        {children}
      </div>
    </div>
  );
}

export default Marquee;
