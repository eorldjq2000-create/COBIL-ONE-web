'use client';

import { useEffect } from 'react';

export default function PrototypeFreeze() {
  useEffect(() => {
    // Prototype Pollution 방어: SheetJS 등 구버전 취약점 차단
    try {
      if (!Object.isFrozen(Object.prototype)) {
        Object.freeze(Object.prototype);
        console.log('[Security] Object.prototype frozen to prevent prototype pollution.');
      }
    } catch (e) {
      console.warn('[Security] Could not freeze Object.prototype:', e);
    }
  }, []);

  return null;
}
