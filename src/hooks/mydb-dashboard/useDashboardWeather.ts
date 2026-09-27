import { useEffect, useMemo, useState } from "react";

export interface DashboardWeather {
  temp: number;
  status: string;
  location: string;
}

const FALLBACK_WEATHER: DashboardWeather = {
  temp: 22,
  status: "맑음",
  location: "서울(기본 위치)",
};

function normalizeWeather(payload: unknown, fallbackLocation: string): DashboardWeather {
  const data = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const nested = data.data && typeof data.data === "object" ? data.data as Record<string, unknown> : {};
  const rawTemp = data.temp ?? data.temperature ?? nested.temp ?? nested.temperature;
  const temp = Number(rawTemp);
  const rawStatus = data.status ?? data.sky ?? nested.status ?? nested.sky;
  const rawLocation = data.location ?? nested.location;
  const location =
    typeof rawLocation === "string" && rawLocation.trim()
      ? rawLocation.trim()
      : fallbackLocation;

  return {
    temp: Number.isFinite(temp) ? Math.round(temp) : FALLBACK_WEATHER.temp,
    status: typeof rawStatus === "string" && rawStatus ? rawStatus : FALLBACK_WEATHER.status,
    location,
  };
}

export function useDashboardWeather() {
  const [weather, setWeather] = useState<DashboardWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [customMascotBubble, setCustomMascotBubble] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const storageKey = "cobil_last_weather";

    const applyWeather = (nextWeather: DashboardWeather) => {
      if (cancelled) return;
      setWeather(nextWeather);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(nextWeather));
      } catch (error) {
        console.warn("Saved weather parse error", error);
      }
    };

    const fetchWeather = async (lat: number, lon: number, defaultLocation?: string) => {
      setWeatherLoading(true);
      try {
        const response = await fetch("/api/finance/weather?lat=" + lat + "&lon=" + lon + "&accept-language=ko");
        if (!response.ok) throw new Error("Weather request failed");
        const json = await response.json();
        const location = defaultLocation ?? (
          typeof json?.location === "string" && json.location.trim()
            ? json.location.trim()
            : "현재 위치"
        );
        const normalized = normalizeWeather(json, location);
        applyWeather({
          ...normalized,
          location,
        });
      } catch (error) {
        console.warn("Failed to load KMA weather data", error);
        applyWeather({ ...FALLBACK_WEATHER, location: defaultLocation ?? "현재 위치" });
      } finally {
        if (!cancelled) setWeatherLoading(false);
      }
    };

    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed = normalizeWeather(JSON.parse(saved), FALLBACK_WEATHER.location);
        setWeather(parsed);
      }
    } catch (error) {
      console.warn("Saved weather parse error", error);
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      void fetchWeather(37.5665, 126.9780, "서울(기본 위치)");
      return () => { cancelled = true; };
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        void fetchWeather(position.coords.latitude, position.coords.longitude);
      },
      () => { void fetchWeather(37.5665, 126.9780, "서울(기본 위치)"); },
      { timeout: 7000 },
    );

    return () => { cancelled = true; };
  }, []);

  const defaultMascotBubble = useMemo(() => {
    if (!weather) return "오늘도 안전하고 활기찬 하루 되세요!";
    if (weather.status === "비") return weather.location + "에 비가 내리고 있어요. 안전에 유의하세요.";
    return weather.location + " 날씨는 " + weather.status + ", " + weather.temp + "°C입니다.";
  }, [weather]);

  return {
    mascotBubble: customMascotBubble ?? defaultMascotBubble,
    setMascotBubble: setCustomMascotBubble,
    weather,
    weatherLoading,
  };
}
