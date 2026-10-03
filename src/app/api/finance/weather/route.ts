import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { reverseGeocodeKo } from '@/lib/geo/reverseGeocode';
import { checkRateLimit } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/http/clientIp';

// Lambert Conformal Conic coordinate projection formula for KMA grid (nx, ny)
function mapToGrid(lat: number, lon: number) {
  const RE = 6371.00877; // Earth radius (km)
  const GRID = 5.0; // Grid spacing (km)
  const SLAT1 = 30.0; // Projection latitude 1 (degree)
  const SLAT2 = 60.0; // Projection latitude 2 (degree)
  const OLON = 126.0; // Reference longitude (degree)
  const OLAT = 38.0; // Reference latitude (degree)
  const XO = 43; // Reference grid X (XO=43, YO=136)
  const YO = 136; // Reference grid Y

  const DEGRAD = Math.PI / 180.0;

  const re = RE / GRID;
  const slat1 = SLAT1 * DEGRAD;
  const slat2 = SLAT2 * DEGRAD;
  const olon = OLON * DEGRAD;
  const olat = OLAT * DEGRAD;

  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (re * sf) / Math.pow(ro, sn);

  let ra = Math.tan(Math.PI * 0.25 + lat * DEGRAD * 0.5);
  ra = (re * sf) / Math.pow(ra, sn);
  let theta = lon * DEGRAD - olon;
  if (theta > Math.PI) theta -= 2.0 * Math.PI;
  if (theta < -Math.PI) theta += 2.0 * Math.PI;
  theta *= sn;

  const nx = Math.floor(ra * Math.sin(theta) + XO + 0.5);
  const ny = Math.floor(ro - ra * Math.cos(theta) + YO + 0.5);
  return { nx, ny };
}

export async function GET(req: NextRequest) {
  try {
    const rateLimit = await checkRateLimit(`pub_finance_weather_${getClientIp(req)}`, 60, 60);
    if (!rateLimit.success) {
      return NextResponse.json(
        { error: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    const { searchParams } = new URL(req.url);
    const latStr = searchParams.get('lat') || '37.5665'; // default: Seoul
    const lonStr = searchParams.get('lon') || '126.9780';
    const lat = Number(latStr);
    const lon = Number(lonStr);

    if (isNaN(lat) || isNaN(lon) || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
    }

    const { nx, ny } = mapToGrid(lat, lon);

    // Retrieve KMA API Key from global_apis config doc
    const db = getAdminDb();
    const configSnap = await db.collection('system_config').doc('global_apis').get();
    if (!configSnap.exists) {
      return NextResponse.json({ error: 'Config document not found' }, { status: 404 });
    }
    const config = configSnap.data() || {};
    const authKey = config.weather_key;
    const isEnabled = config.weather_enabled;

    if (!isEnabled || !authKey) {
      return NextResponse.json({ error: 'Weather API is disabled or key not set' }, { status: 400 });
    }

    const locationPromise = reverseGeocodeKo(lat, lon).catch(() => null);

    // KST calculation (UTC + 9 hours)
    const kstOffset = 9 * 60 * 60 * 1000;
    const nowKst = new Date(Date.now() + kstOffset);
    
    // 초단기실황(getUltraSrtNcst)은 매시간 40분에 업데이트 됨.
    // 현재 분(minute)이 40분 미만이면 이전 시간대 정각 데이터를 요청.
    if (nowKst.getUTCMinutes() < 40) {
      nowKst.setUTCHours(nowKst.getUTCHours() - 1);
    }

    const yyyy = nowKst.getUTCFullYear();
    const mm = String(nowKst.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(nowKst.getUTCDate()).padStart(2, '0');
    const base_date = `${yyyy}${mm}${dd}`;
    const base_time = `${String(nowKst.getUTCHours()).padStart(2, '0')}00`;

    const url = `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst?serviceKey=${authKey}&pageNo=1&numOfRows=100&dataType=JSON&base_date=${base_date}&base_time=${base_time}&nx=${nx}&ny=${ny}`;
    
    let finalTemp: number | null = null;
    let status = '맑음';

    try {
      const res = await fetchWithTimeout(url, {}, 10000);
      if (!res.ok) throw new Error(`KMA fetch failed: ${res.statusText}`);
      
      const json = await res.json();
      const items = json?.response?.body?.items?.item;

      if (items && Array.isArray(items)) {
        let pty = 0; // 강수형태
        for (const item of items) {
          if (item.category === 'T1H') finalTemp = parseFloat(item.obsrValue);
          if (item.category === 'PTY') pty = parseInt(item.obsrValue, 10);
        }

        // PTY (강수형태): 0(없음), 1(비), 2(비/눈), 3(눈), 5(빗방울), 6(빗방울눈날림), 7(눈날림)
        if (pty > 0) {
          if (pty === 1 || pty === 5 || pty === 6) status = '비';
          else if (pty === 2 || pty === 3 || pty === 7) status = '눈';
        }
      }
    } catch (err) {
      console.warn('KMA JSON parse or fetch failed:', err);
    }

    // Fallback to Open-Meteo if KMA fails or is invalid
    if (finalTemp === null) {
      console.log('Falling back to Open-Meteo...');
      const meteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
      const meteoRes = await fetchWithTimeout(meteoUrl, {}, 10000);
      if (meteoRes.ok) {
        const meteoData = await meteoRes.json();
        if (meteoData && meteoData.current_weather) {
          finalTemp = meteoData.current_weather.temperature;
          const code = meteoData.current_weather.weathercode;
          if (code === 3 || code === 45 || code === 48) status = '흐림';
          else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || (code >= 95)) status = '비';
          else if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) status = '눈';
          else status = '맑음';
        }
      }
    }

    if (finalTemp === null) {
      return NextResponse.json({ error: 'Failed to retrieve weather info' }, { status: 404 });
    }

    const location = await locationPromise;

    return NextResponse.json({
      temp: finalTemp,
      status,
      nx,
      ny,
      tmfc: `${base_date}${base_time}`,
      location,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
