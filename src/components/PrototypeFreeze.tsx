'use client';

import { useEffect } from 'react';

export default function PrototypeFreeze() {
  useEffect(() => {
    // Prototype Pollution 방어 목적으로 Object.prototype을 얼리면(freeze),
    // 외부 라이브러리(big.js, recharts 등)가 인스턴스에 valueOf 등을 재정의할 때 
    // TypeError: Cannot assign to read only property 'valueOf' 에러가 발생합니다.
    // 따라서 전역 프로토타입 freeze는 해제해야 합니다.
    console.warn('[Security] Object.prototype freezing is disabled due to library conflicts.');
  }, []);

  return null;
}
