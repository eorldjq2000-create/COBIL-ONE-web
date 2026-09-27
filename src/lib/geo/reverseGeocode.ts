import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';

// ponytail: 인스턴스 메모리 캐시, 트래픽 늘면 Firestore 캐시로
export const geoCache = new Map<string, string>();

export async function reverseGeocodeKo(lat: number, lon: number): Promise<string | null> {
  if (
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < 33 ||
    lat > 39 ||
    lon < 124 ||
    lon > 132
  ) {
    return null;
  }

  const latFixed = lat.toFixed(2);
  const lonFixed = lon.toFixed(2);
  const key = `${latFixed},${lonFixed}`;
  if (geoCache.has(key)) {
    return geoCache.get(key) ?? null;
  }

  try {
    const rate = await checkRateLimit('nominatim:global', 1, 1);
    if (!rate.success) {
      return null;
    }

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latFixed}&lon=${lonFixed}&zoom=14&accept-language=ko`;

    const res = await fetchWithTimeout(
      url,
      { headers: { 'User-Agent': 'COBIL-ONE/1.0 (https://cobilone.cobil.kr)' } },
      3000
    );

    if (!res.ok) {
      return null;
    }

    const data = await res.json();
    const address = data?.address;
    if (!address || typeof address !== 'object') {
      return null;
    }

    const city = address.city || address.province || address.state || '';
    const district = address.borough || address.county || address.city_district || '';
    const neighborhood = address.suburb || address.quarter || address.neighbourhood || '';

    const parts = [city, district, neighborhood].filter(Boolean);
    const result = parts.length > 0 ? parts.join(' ') : null;

    if (result) {
      if (geoCache.size >= 500) {
        const oldestKey = geoCache.keys().next().value;
        if (oldestKey !== undefined) {
          geoCache.delete(oldestKey);
        }
      }
      geoCache.set(key, result);
    }

    return result;
  } catch {
    return null;
  }
}
