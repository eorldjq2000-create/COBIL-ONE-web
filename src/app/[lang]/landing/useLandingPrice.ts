import { useEffect, useState } from 'react';

export function useLandingPrice() {
  const [basePrice, setBasePrice] = useState(10000);

  useEffect(() => {
    let alive = true;

    async function fetchPrice() {
      try {
        const res = await fetch('/api/public/site-config');
        if (!res.ok) {
          return;
        }
        const data = await res.json();
        if (
          alive &&
          typeof data?.corePrice === 'number' &&
          Number.isFinite(data.corePrice) &&
          data.corePrice > 0
        ) {
          setBasePrice(data.corePrice);
        }
      } catch {
        // 네트워크 또는 파싱 에러 시 기본값 10000 유지
      }
    }

    void fetchPrice();

    return () => {
      alive = false;
    };
  }, []);

  return basePrice;
}

