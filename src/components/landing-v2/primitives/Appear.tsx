'use client';

import React from 'react';

interface AppearProps extends React.HTMLAttributes<HTMLElement> {
  delay?: number;
  as?: React.ElementType;
  children: React.ReactNode;
}

export function Appear({
  delay = 0,
  as: Component = 'div',
  className = '',
  style,
  children,
  ...props
}: AppearProps) {
  const combinedStyle: React.CSSProperties = {
    ...style,
    animationDelay: delay > 0 ? `${delay}ms` : undefined,
  };

  return (
    <Component
      className={`appear ${className}`.trim()}
      style={combinedStyle}
      {...props}
    >
      {children}
    </Component>
  );
}

export default Appear;
