'use client';

import React from 'react';
import { getAssetSlot } from '@/data/landing/assetSlots';
import { isSlotFilePresent } from '@/data/landing/slotManifest.generated';

interface LandingSlotProps {
  id: string;
  className?: string;
  fallback?: React.ReactNode;
  children?: React.ReactNode;
  videoRef?: React.Ref<HTMLVideoElement>;
}

export function LandingSlot({
  id,
  className = '',
  fallback,
  children,
  videoRef,
}: LandingSlotProps) {
  const slot = getAssetSlot(id);
  if (!slot) {
    return fallback ? <>{fallback}</> : null;
  }

  const hasWebm = isSlotFilePresent(slot.sources.webm);
  const hasMp4 = isSlotFilePresent(slot.sources.mp4);
  const hasWebp = isSlotFilePresent(slot.sources.webp);
  const hasPng = isSlotFilePresent(slot.sources.png);
  const isVideoPresent = slot.kind === 'video' && (hasWebm || hasMp4);
  const isImagePresent = slot.kind === 'image' && (hasWebp || hasPng);

  if (isVideoPresent) {
    return (
      <video
        ref={videoRef}
        className={`w-full h-full object-cover ${className}`.trim()}
        autoPlay
        muted
        loop
        playsInline
        preload="none"
        poster={slot.poster}
        aria-hidden="true"
      >
        {hasWebm && slot.sources.webm && (
          <source src={slot.sources.webm} type="video/webm" />
        )}
        {hasMp4 && slot.sources.mp4 && (
          <source src={slot.sources.mp4} type="video/mp4" />
        )}
      </video>
    );
  }

  if (isImagePresent) {
    const imgSrc = hasWebp ? slot.sources.webp : slot.sources.png;
    return (
      <img
        src={imgSrc}
        alt={slot.alt_ko}
        width={slot.width}
        height={slot.height}
        className={`w-full h-full object-cover ${className}`.trim()}
        loading="lazy"
      />
    );
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  if (children) {
    return <>{children}</>;
  }

  return (
    <div
      className={`w-full h-full min-h-[160px] rounded-xl flex items-center justify-center bg-zinc-900/40 border border-white/5 ${className}`.trim()}
      data-slot-id={id}
      data-fallback-mode={slot.fallback}
    />
  );
}

export default LandingSlot;
