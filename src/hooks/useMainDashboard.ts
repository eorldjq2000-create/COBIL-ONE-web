'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export interface UserInfo {
  user_id: string;
  email: string;
  name: string;
  role: '학생' | '학부모' | '강사' | '원장';
}

export interface Academy {
  academy_id: string;
  name: string;
  target: string;
  category: string;
  lat: number;
  lng: number;
  homepage_url: string;
  is_premium: boolean;
  distance?: number;
}

export function useMainDashboard() {
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [academies, setAcademies] = useState<Academy[]>([]);
  const [filteredAcademies, setFilteredAcademies] = useState<Academy[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);

  const [selectedTarget, setSelectedTarget] = useState<string>('전체');
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');

  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [currentRadius, setCurrentRadius] = useState<number>(10);
  const [isLocationFallback, setIsLocationFallback] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const res = await fetch('/api/auth/me');
        if (!res.ok) {
          router.push('/login');
          return;
        }
        const data = await res.json();
        setUser(data.user);
      } catch (err) {
        console.error('Fetch user error:', err);
        router.push('/login');
      }
    };
    fetchUser();
  }, [router]);

  useEffect(() => {
    if (!user) return;

    const GangnamCoords = { lat: 37.4979, lng: 127.0276 };

    const getPosition = () => {
      return new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 8000,
          maximumAge: 0,
        });
      });
    };

    const initializeData = async () => {
      setLoading(true);
      let coords = GangnamCoords;

      try {
        if ('geolocation' in navigator) {
          const position = await getPosition();
          coords = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          };
          setIsLocationFallback(false);
          showToast('내 위치가 성공적으로 인식되었습니다.');
        } else {
          setIsLocationFallback(true);
          showToast('GPS 위치 찾기를 지원하지 않는 브라우저입니다. 기본 위치(강남역)로 지정합니다.');
        }
      } catch (error) {
        console.warn('Geolocation error, falling back to Gangnam:', error);
        setIsLocationFallback(true);
        showToast('위치 정보 접근 권한이 거부되었거나 제한시간이 초과되어 기본 위치(강남역)로 검색합니다.');
      }

      setUserCoords(coords);

      try {
        const res = await fetch('/api/academies');
        if (res.ok) {
          const data = await res.json();
          setAcademies(data.academies || []);
        } else {
          showToast('학원 정보를 불러오지 못했습니다.');
        }
      } catch (err) {
        console.error('Fetch academies error:', err);
        showToast('서버와의 통신에 실패했습니다.');
      } finally {
        setLoading(false);
      }
    };

    initializeData();
  }, [user]);

  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  useEffect(() => {
    if (!userCoords || academies.length === 0) return;

    const withDistance = academies.map((ac) => ({
      ...ac,
      distance: calculateDistance(userCoords.lat, userCoords.lng, ac.lat, ac.lng),
    }));

    const radiuses = [10, 20, 50, 100, 250, 500, 1000, 99999];
    let recommended: Academy[] = [];
    let matchedRadius = 10;

    for (const r of radiuses) {
      const inRadius = withDistance.filter((ac) => (ac.distance || 0) <= r);
      if (inRadius.length >= 7 || r === 99999) {
        recommended = inRadius;
        matchedRadius = r;
        break;
      }
    }

    setCurrentRadius(matchedRadius);

    let finalFiltered = recommended;

    if (selectedTarget !== '전체') {
      finalFiltered = finalFiltered.filter((ac) => ac.target === selectedTarget);
    }

    if (selectedCategory !== '전체') {
      finalFiltered = finalFiltered.filter((ac) => ac.category === selectedCategory);
    }

    finalFiltered.sort((a, b) => (a.distance || 0) - (b.distance || 0));

    setFilteredAcademies(finalFiltered);
  }, [userCoords, academies, selectedTarget, selectedCategory]);

  return {
    user,
    academies,
    filteredAcademies,
    loading,
    mapError,
    setMapError,
    selectedTarget,
    setSelectedTarget,
    selectedCategory,
    setSelectedCategory,
    userCoords,
    currentRadius,
    isLocationFallback,
    toastMessage,
    showToast
  };
}
