import React, { useState, useEffect } from 'react';

interface AnimatedHeadingProps {
  text: string;
}

export const AnimatedHeading: React.FC<AnimatedHeadingProps> = ({ text }) => {
  const [animate, setAnimate] = useState(false);
  const initialDelay = 200;
  const charDelay = 30;
  const duration = 500;

  useEffect(() => {
    const timer = setTimeout(() => setAnimate(true), initialDelay);
    return () => clearTimeout(timer);
  }, []);

  const lines = text.split('\n');

  return (
    <h1 
      className="text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-normal mb-4 text-white block leading-[1.15]"
      style={{ letterSpacing: '-0.04em' }}
    >
      {lines.map((line, lineIndex) => {
        const lineLength = line.length;
        return (
          <span key={lineIndex} className="block">
            {line.split('').map((char, charIndex) => {
              // 명세서 상의 정확한 지연 시간 계산식
              const calculatedDelay = (lineIndex * lineLength * charDelay) + (charIndex * charDelay);
              
              return (
                <span
                  key={charIndex}
                  className="inline-block transition-all transform"
                  style={{
                    opacity: animate ? 1 : 0,
                    transform: animate ? 'translateX(0)' : 'translateX(-18px)',
                    transitionDuration: `${duration}ms`,
                    transitionDelay: `${calculatedDelay}ms`,
                    transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  {char === ' ' ? '\u00A0' : char}
                </span>
              );
            })}
          </span>
        );
      })}
    </h1>
  );
};
