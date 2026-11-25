import { useEffect, useState } from 'react';
import { isLocalInstallMode } from '@/lib/local/localMode';

export function useLandingPrice(): number {
  const [basePrice, setBasePrice] = useState(10000);

  useEffect(() => {
    if (isLocalInstallMode()) return;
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
        // Fallback to default 10,000 on network error
      }
    }

    void fetchPrice();

    return () => {
      alive = false;
    };
  }, []);

  return basePrice;
}

export default useLandingPrice;
