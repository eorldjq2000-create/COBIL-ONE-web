"use client";

import React from "react";

interface LiquidGlassCardProps {
  children: React.ReactNode;
  title?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  onClick?: () => void;
  bgImage?: string;
  bgClassName?: string;
}

export default function LiquidGlassCard({
  children,
  title,
  badge,
  action,
  className = "",
  onClick,
  bgImage,
  bgClassName = "",
}: LiquidGlassCardProps) {
  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden rounded-3xl p-5 border border-white/30 dark:border-neutral-800/80 bg-white/70 dark:bg-neutral-900/70 backdrop-blur-md backdrop-saturate-150 shadow-xl shadow-neutral-900/5 dark:shadow-black/20 transition-all duration-200 ${
        onClick ? "cursor-pointer active:scale-[0.98] hover:border-blue-400/50" : ""
      } ${className}`}
    >
      {/* Top Liquid Reflection Highlight */}
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-white/50 dark:via-blue-500/30 to-transparent pointer-events-none" />

      {/* Optional Background Image */}
      {bgImage && (
        <div 
          className={`absolute inset-0 pointer-events-none ${bgClassName}`}
          style={{
            backgroundImage: `url('${bgImage}')`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      )}

      {/* Card Header if title or badge exists */}
      {(title || badge || action) && (
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-neutral-200/50 dark:border-neutral-800/50">
          <div className="flex items-center gap-2">
            {title && <h3 className="font-extrabold text-base text-neutral-900 dark:text-white tracking-tight">{title}</h3>}
            {badge}
          </div>
          {action}
        </div>
      )}

      {/* Card Content */}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
