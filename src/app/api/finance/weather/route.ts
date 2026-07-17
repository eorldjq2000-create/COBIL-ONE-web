import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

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
    const { searchParams } = new URL(req.url);
    const latStr = searchParams.get('lat') || '37.5665'; // default: Seoul
    const lonStr = searchParams.get('lon') || '126.9780';
    const lat = Number(latStr);
    const lon = Number(lonStr);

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

    // KST calculation (UTC + 9 hours)
    // 15 minutes buffer to ensure data publication on KMA servers
    const kstOffset = 9 * 60 * 60 * 1000;
    const buffer = 15 * 60 * 1000;
    const nowKst = new Date(Date.now() + kstOffset - buffer);

    const yyyy = nowKst.getFullYear();
    const mm = String(nowKst.getMonth() + 1).padStart(2, '0');
    const dd = String(nowKst.getDate()).padStart(2, '0');
    const hh = String(nowKst.getHours()).padStart(2, '0');
    const minVal = nowKst.getMinutes();
    const roundedMin = String(Math.floor(minVal / 10) * 10).padStart(2, '0');
    const tmfc = `${yyyy}${mm}${dd}${hh}${roundedMin}`;

    const tmefKst = new Date(nowKst.getTime() + 1 * 60 * 60 * 1000);
    const tmefYyyy = tmefKst.getFullYear();
    const tmefMm = String(tmefKst.getMonth() + 1).padStart(2, '0');
    const tmefDd = String(tmefKst.getDate()).padStart(2, '0');
    const tmefHh = String(tmefKst.getHours()).padStart(2, '0');
    const tmef = `${tmefYyyy}${tmefMm}${tmefDd}${tmefHh}00`;

    const fetchVar = async (variable: string) => {
      const url = `https://apihub.kma.go.kr/api/typ01/cgi-bin/url/nph-dfs_vsrt_grd?tmfc=${tmfc}&tmef=${tmef}&vars=${variable}&authKey=${authKey}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`KMA fetch failed for ${variable}`);
      const text = await res.text();
      
      const lines = text.split('\n');
      for (const line of lines) {
        if (line.startsWith('#') || !line.trim()) continue;
        const parts = line.split(',');
        if (parts.length >= 3) {
          const curNx = parseInt(parts[0], 10);
          const curNy = parseInt(parts[1], 10);
          const val = parseFloat(parts[2]);
          if (curNx === nx && curNy === ny) {
            return val;
          }
        }
      }
      return null;
    };

    // Parallel fetch for weather variables
    const [temp, pty, sky] = await Promise.all([
      fetchVar('T1H').catch(() => null),
      fetchVar('PTY').catch(() => null),
      fetchVar('SKY').catch(() => null)
    ]);

    let finalTemp = temp;
    let status = '맑음';

    if (finalTemp === null) {
      console.log('KMA fetch failed or returned null, falling back to Open-Meteo...');
      // Fallback to Open-Meteo
      const meteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
      const meteoRes = await fetch(meteoUrl);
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
    } else {
      // Map weather status from KMA variables
      if (pty !== null && pty > 0) {
        if (pty === 1 || pty === 5 || pty === 6) {
          status = '비';
        } else if (pty === 2 || pty === 3 || pty === 7) {
          status = '눈';
        }
      } else if (sky !== null) {
        if (sky === 3 || sky === 4) {
          status = '흐림';
        }
      }
    }

    if (finalTemp === null) {
      return NextResponse.json({ error: 'Failed to retrieve grid weather information from both KMA and fallback' }, { status: 404 });
    }

    return NextResponse.json({
      temp: finalTemp,
      status,
      nx,
      ny,
      tmfc
    });
  } catch (error: any) {
    console.error('GET weather API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
