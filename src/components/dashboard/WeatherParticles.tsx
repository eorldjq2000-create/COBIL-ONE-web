"use client";

import { useMemo } from "react";

export default function WeatherParticles({ status }: { status: string }) {
  const particles = useMemo(() => {
    if (status === "비") {
      return Array.from({ length: 40 }).map((_, i) => (
        <div
          key={i}
          className="rain-line"
          style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * -100}px`,
            animationDelay: `${Math.random() * 0.8}s`,
            animationDuration: `${0.5 + Math.random() * 0.3}s`
          }}
        />
      ));
    }
    if (status === "눈") {
      return Array.from({ length: 60 }).map((_, i) => (
        <div
          key={i}
          className="snow-dot"
          style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * -50}px`,
            animationDelay: `${Math.random() * 3}s`,
            animationDuration: `${2.5 + Math.random() * 2}s`,
            width: `${4 + Math.random() * 4}px`,
            height: `${4 + Math.random() * 4}px`,
            opacity: Math.random() * 0.8 + 0.2
          }}
        />
      ));
    }
    if (status === "흐림") {
      return Array.from({ length: 15 }).map((_, i) => (
        <div
          key={i}
          className="mist-cloud-layer"
          style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
            width: `${100 + Math.random() * 200}px`,
            height: `${50 + Math.random() * 100}px`,
            animationDelay: `${Math.random() * 15}s`,
            animationDuration: `${15 + Math.random() * 10}s`
          }}
        />
      ));
    }
    if (status === "맑음") {
      return Array.from({ length: 12 }).map((_, i) => (
        <div
          key={i}
          className="sun-sparkle"
          style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
            animationDelay: `${Math.random() * 4.5}s`,
            animationDuration: `${3 + Math.random() * 3}s`
          }}
        />
      ));
    }
    return null;
  }, [status]);

  if (!particles) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden" aria-hidden="true">
      {particles}
    </div>
  );
}
