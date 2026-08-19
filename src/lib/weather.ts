/**
 * Real-time Weather Service (OpenWeather API Integration)
 */

export interface WeatherData {
  temp: number;
  condition: string; // 'Clear' | 'Clouds' | 'Rain' | 'Snow' | 'Thunderstorm' | 'Drizzle' | 'Mist'
  humidity: number;
  windSpeed: number;
  cityName: string;
  isLive: boolean; // 실시간 API 연동 여부 배지 표기용
}

export async function fetchRealTimeWeather(lat: number, lon: number, apiKey?: string): Promise<WeatherData> {
  // If no API Key is provided, fallback to default mock weather data based on coordinate simulation
  if (!apiKey || apiKey.trim() === '') {
    return getFallbackWeather(lat, lon);
  }

  try {
    const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=kr`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`OpenWeather API returned status ${res.status}`);
    }
    const data = await res.json();
    return {
      temp: Math.round(data.main?.temp ?? 22),
      condition: data.weather?.[0]?.main ?? 'Clear',
      humidity: data.main?.humidity ?? 60,
      windSpeed: data.wind?.speed ?? 2,
      cityName: data.name ?? '지정 구역',
      isLive: true
    };
  } catch (err) {
    console.warn("Failed to fetch live weather, falling back to mock:", err);
    return getFallbackWeather(lat, lon);
  }
}

function getFallbackWeather(lat: number, lon: number): WeatherData {
  // Simple deterministic simulation based on coordinates so it's not totally static
  const pseudoHour = new Date().getHours();
  const baseTemp = 18 + Math.sin((pseudoHour - 6) / 24 * 2 * Math.PI) * 6; // 12C to 24C daily range
  const condition = (lat + lon + pseudoHour) % 4 === 0 ? 'Clouds' : ((lat + lon + pseudoHour) % 5 === 0 ? 'Rain' : 'Clear');
  
  return {
    temp: Math.round(baseTemp),
    condition: condition,
    humidity: 55 + Math.floor(Math.sin(pseudoHour) * 15),
    windSpeed: 1.5 + (pseudoHour % 3) * 0.5,
    cityName: '본사 (시뮬레이션)',
    isLive: false
  };
}
