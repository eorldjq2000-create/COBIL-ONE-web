'use client';

import React, { useEffect, useRef } from 'react';
import LandingSlot from '../primitives/LandingSlot';

export function HeroBackground() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fadingOutRef = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let animId: number;
    const checkLoop = () => {
      if (video.duration > 0) {
        const timeLeft = video.duration - video.currentTime;
        if (timeLeft <= 0.55 && !fadingOutRef.current) {
          fadingOutRef.current = true;
          video.style.transition = 'opacity 250ms ease';
          video.style.opacity = '0';
        } else if (timeLeft > 0.55 && fadingOutRef.current) {
          fadingOutRef.current = false;
          video.style.opacity = '1';
        }
      }
      animId = requestAnimationFrame(checkLoop);
    };

    animId = requestAnimationFrame(checkLoop);

    const handleSeeked = () => {
      fadingOutRef.current = false;
      video.style.opacity = '1';
    };
    video.addEventListener('seeked', handleSeeked);

    return () => {
      cancelAnimationFrame(animId);
      video.removeEventListener('seeked', handleSeeked);
    };
  }, []);

  const gradientFallback = (
    <div className="absolute inset-0 w-full h-full pointer-events-none">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 80% at 70% 20%, rgba(123,57,252,0.35), transparent 60%), radial-gradient(80% 60% at 20% 80%, rgba(59,130,246,0.15), transparent 60%)',
        }}
      />
      <svg
        className="absolute inset-0 w-full h-full opacity-[0.06]"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <filter id="hero-noise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#hero-noise)" />
      </svg>
    </div>
  );

  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none z-0"
      aria-hidden="true"
    >
      <LandingSlot
        id="hero-bg"
        videoRef={videoRef}
        fallback={gradientFallback}
      />
      {/* 2-layer scrim gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, var(--l-bg) 0%, transparent 60%), linear-gradient(to top, var(--l-bg) 0%, transparent 50%)',
        }}
      />
    </div>
  );
}

export default HeroBackground;
