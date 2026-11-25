import { useCallback, useEffect, useMemo, useState } from "react";
import {
  findWeatherRegion,
  DEFAULT_WEATHER_REGION,
} from "@/lib/weather/regions";
import { isLocalInstallMode } from "@/lib/local/localMode";

export interface DashboardWeather {
  temp: number;
  status: string;
  location: string;
}

const FALLBACK_WEATHER: DashboardWeather = {
  temp: 22,
  status: "맑음",
  location: "서울",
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

const REGION_STORAGE_KEY = "cobil_weather_region";

function getInitialRegion(): string {
  if (typeof window === "undefined") return DEFAULT_WEATHER_REGION;
  try {
    const saved = window.localStorage.getItem(REGION_STORAGE_KEY);
    if (saved && findWeatherRegion(saved)) {
      return saved;
    }
  } catch (error) {
    console.warn("Saved weather region read error", error);
  }
  return DEFAULT_WEATHER_REGION;
}

export function useDashboardWeather() {
  const [region, setRegionState] = useState<string>(getInitialRegion);
  const [weather, setWeather] = useState<DashboardWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [customMascotBubble, setCustomMascotBubble] = useState<string | null>(null);

  const fetchWeather = useCallback(async (code: string) => {
    const regionInfo = findWeatherRegion(code) || findWeatherRegion(DEFAULT_WEATHER_REGION)!;
    const fallbackLocation = regionInfo.name;
    const cacheKey = `cobil_last_weather:${regionInfo.code}`;

    if (isLocalInstallMode()) {
      setWeather({ ...FALLBACK_WEATHER, location: fallbackLocation });
      return;
    }

    setWeatherLoading(true);
    try {
      const response = await fetch(`/api/finance/weather?region=${encodeURIComponent(regionInfo.code)}`);
      if (!response.ok) throw new Error("Weather request failed");
      const json = await response.json();
      const normalized = normalizeWeather(json, fallbackLocation);
      setWeather(normalized);
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(normalized));
      } catch (e) {
        console.warn("Weather cache save error", e);
      }
    } catch (error) {
      console.warn("Failed to load KMA weather data", error);
      setWeather({ ...FALLBACK_WEATHER, location: fallbackLocation });
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  const setRegion = useCallback((code: string) => {
    const valid = findWeatherRegion(code) ? code : DEFAULT_WEATHER_REGION;
    setRegionState(valid);
    try {
      window.localStorage.setItem(REGION_STORAGE_KEY, valid);
    } catch (e) {
      console.warn("Weather region save error", e);
    }
    void fetchWeather(valid);
  }, [fetchWeather]);

  useEffect(() => {
    const currentRegion = findWeatherRegion(region) || findWeatherRegion(DEFAULT_WEATHER_REGION)!;
    const cacheKey = `cobil_last_weather:${currentRegion.code}`;
    try {
      const saved = window.localStorage.getItem(cacheKey);
      if (saved) {
        const parsed = normalizeWeather(JSON.parse(saved), currentRegion.name);
        setWeather(parsed);
      }
    } catch (error) {
      console.warn("Saved weather parse error", error);
    }

    void fetchWeather(currentRegion.code);
  }, [region, fetchWeather]);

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
    region,
    setRegion,
  };
}
