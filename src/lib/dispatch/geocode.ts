export interface GeocodeResult {
  lat: number;
  lng: number;
}

export interface GeocodeOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  apiKey?: string;
}

/**
 * 카카오 로컬 REST API를 사용하여 주소를 위경도 좌표로 변환한다.
 * - API 키가 없거나 주소가 비어있으면 즉시 null (외부 호출 0회).
 * - 3초 타임아웃, 네트워크 실패, 0건, 응답 파싱 실패 시 모두 null 반환 (예외를 밖으로 던지지 않음).
 */
export async function geocodeAddress(
  address: string | null | undefined,
  opts?: GeocodeOptions
): Promise<GeocodeResult | null> {
  const apiKey = opts?.apiKey ?? process.env.KAKAO_REST_API_KEY;
  if (!apiKey || typeof apiKey !== 'string' || apiKey.trim() === '') {
    return null;
  }

  if (!address || typeof address !== 'string' || address.trim() === '') {
    return null;
  }

  const timeoutMs = opts?.timeoutMs ?? 3000;
  const fetchFn = opts?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(address.trim())}`;
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        Authorization: `KakaoAK ${apiKey.trim()}`,
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const data: any = await res.json().catch(() => null);
    if (!data || !Array.isArray(data.documents) || data.documents.length === 0) {
      return null;
    }

    const doc = data.documents[0];
    const lat = typeof doc.y === 'number' ? doc.y : parseFloat(doc.y);
    const lng = typeof doc.x === 'number' ? doc.x : parseFloat(doc.x);

    if (isNaN(lat) || isNaN(lng) || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }

    return { lat, lng };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
