'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { setOptions, importLibrary } from '@googlemaps/js-api-loader';
import { useLanguage } from "@/contexts/LanguageContext";

interface UserInfo {
  user_id: string;
  email: string;
  name: string;
  role: '학생' | '학부모' | '강사' | '원장';
}

interface Academy {
  academy_id: string;
  name: string;
  target: string;
  category: string;
  lat: number;
  lng: number;
  homepage_url: string;
  is_premium: boolean;
  distance?: number; // Calculated distance in km
}

export default function MainDashboard() {
    const { t } = useLanguage();
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [academies, setAcademies] = useState<Academy[]>([]);
  const [filteredAcademies, setFilteredAcademies] = useState<Academy[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);

  // Filters
  const [selectedTarget, setSelectedTarget] = useState<string>('전체');
  const [selectedCategory, setSelectedCategory] = useState<string>('전체');

  // Location and search radius
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [currentRadius, setCurrentRadius] = useState<number>(10); // in km
  const [isLocationFallback, setIsLocationFallback] = useState(false);

  // UI Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);

  // Show dynamic toast notifications
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // 1. Fetch user authentication info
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

  // 2. Request user geolocation and then fetch academy list
  useEffect(() => {
    if (!user) return;

    const GangnamCoords = { lat: 37.4979, lng: 127.0276 }; // Default fallback coordinates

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

      // Fetch academies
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

  // 3. Haversine distance calculator
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371; // Radius of the Earth in km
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

  // 4. Filter & Recommend Logic (Min 7 items required)
  useEffect(() => {
    if (!userCoords || academies.length === 0) return;

    // First compute all distances
    const withDistance = academies.map((ac) => ({
      ...ac,
      distance: calculateDistance(userCoords.lat, userCoords.lng, ac.lat, ac.lng),
    }));

    // Perform radius expansion starting from 10km, expanding up to 1000km if necessary
    const radiuses = [10, 20, 50, 100, 250, 500, 1000, 99999];
    let recommended: Academy[] = [];
    let matchedRadius = 10;

    for (const r of radiuses) {
      // Filter by radius first
      const inRadius = withDistance.filter((ac) => (ac.distance || 0) <= r);
      if (inRadius.length >= 7 || r === 99999) {
        recommended = inRadius;
        matchedRadius = r;
        break;
      }
    }

    setCurrentRadius(matchedRadius);

    // Apply front-end Category and Target filters on top of the recommended pool
    let filtered = [...recommended];
    if (selectedTarget !== '전체') {
      filtered = filtered.filter((ac) => ac.target.includes(selectedTarget));
    }
    if (selectedCategory !== '전체') {
      filtered = filtered.filter((ac) => ac.category === selectedCategory);
    }

    // Sort: Premium first, then closest distance
    filtered.sort((a, b) => {
      if (a.is_premium && !b.is_premium) return -1;
      if (!a.is_premium && b.is_premium) return 1;
      return (a.distance || 0) - (b.distance || 0);
    });

    setFilteredAcademies(filtered);
  }, [userCoords, academies, selectedTarget, selectedCategory]);

  // 5. Initialize and update Google Maps
  useEffect(() => {
    if (!userCoords || loading) return;

    // Catch Google Maps script authentication failures and output diagnostics on screen
    (window as any).gm_authFailure = () => {
      setMapError(
        'Google Maps 인증 실패: 입력하신 API Key가 유효하지 않거나, Google Cloud Console에서 "Maps JavaScript API" 활성화가 되지 않았습니다. 또는 결제 계정(Billing) 등록이 연동되지 않았을 수 있습니다. 브라우저 개발자 도구(F12) 콘솔 창에 출력되는 구글 에러 링크와 구체적인 에러 코드(예: ApiNotActivatedMapError, InvalidKeyMapError)를 확인해 주세요.'
      );
    };

    const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!mapsKey || mapsKey === 'YOUR_GOOGLE_MAPS_API_KEY') {
      setMapError('Google Maps API Key가 설정되지 않았습니다. .env.local 파일을 구성해 주세요.');
      return;
    }

    setMapError(null);

    setOptions({
      key: mapsKey,
      v: 'weekly',
    });

    importLibrary('maps').then(() => {
      if (!mapRef.current) return;

      // 1. Create Map Instance if not created
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new google.maps.Map(mapRef.current, {
          center: userCoords,
          zoom: 14,
          mapId: 'DEMO_MAP_ID', // Next-gen maps styling optional
          fullscreenControl: false,
          streetViewControl: false,
          mapTypeControl: false,
        });
      } else {
        mapInstanceRef.current.setCenter(userCoords);
      }

      // 2. Clear old markers
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];

      const map = mapInstanceRef.current;

      // 3. User Marker
      const userMarker = new google.maps.Marker({
        position: userCoords,
        map,
        title: '내 위치',
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#6366F1',
          fillOpacity: 1,
          strokeColor: '#FFFFFF',
          strokeWeight: 2,
        },
      });
      markersRef.current.push(userMarker);

      // 4. Academy Markers
      filteredAcademies.forEach((ac) => {
        const marker = new google.maps.Marker({
          position: { lat: ac.lat, lng: ac.lng },
          map,
          title: ac.name,
          icon: ac.is_premium
            ? {
                // Gold Premium Marker
                path: 'M12 .587l3.668 7.431 8.2 1.191-5.934 5.784 1.4 8.168L12 18.896l-7.334 3.857 1.4-8.168L.133 9.409l8.2-1.191L12 .587z',
                fillColor: '#F59E0B',
                fillOpacity: 1,
                strokeColor: '#D97706',
                strokeWeight: 1.5,
                scale: 1,
                anchor: new google.maps.Point(12, 12),
              }
            : {
                // Blue Normal Marker
                path: google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
                fillColor: '#3B82F6',
                fillOpacity: 1,
                strokeColor: '#1D4ED8',
                strokeWeight: 1,
                scale: 5,
              },
        });

        // Add Click listener to marker
        const infoWindow = new google.maps.InfoWindow({
          content: `
            <div style="font-family: sans-serif; padding: 4px; min-width: 150px; color: #1e293b;">
              <h3 style="font-size: 14px; font-weight: 700; margin-bottom: 4px; color: #0f172a;">${
                ac.is_premium ? '⭐ ' : ''
              }${ac.name}</h3>
              <p style="font-size: 11px; margin: 2px 0;">대상: ${ac.target}</p>
              <p style="font-size: 11px; margin: 2px 0;">분야: ${ac.category}</p>
              <p style="font-size: 11px; margin: 2px 0; color: #6366f1; font-weight: 600;">거리: ${ac.distance?.toFixed(
                2
              )}km</p>
              <button 
                id="infowindow-btn-${ac.academy_id}" 
                style="margin-top: 6px; width: 100%; font-size: 11px; padding: 4px 8px; background: #6366F1; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: 600;"
              >
                홈페이지 방문
              </button>
            </div>
          `,
        });

        marker.addListener('click', () => {
          infoWindow.open(map, marker);

          // InfoWindow open delay is needed to bind event listeners
          setTimeout(() => {
            const btn = document.getElementById(`infowindow-btn-${ac.academy_id}`);
            if (btn) {
              btn.addEventListener('click', () => handleAcademySelect(ac));
            }
          }, 200);
        });

        markersRef.current.push(marker);
      });
    });
  }, [userCoords, filteredAcademies, loading]);

  // 6. Handle Academy click event, insert log and redirect
  const handleAcademySelect = async (academy: Academy) => {
    showToast(`${academy.name} 로그를 기록하고 홈페이지로 이동합니다.`);

    try {
      // Send click log to Sheets in the background
      fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ academy_id: academy.academy_id }),
      }).catch((err) => console.error('Silent log error:', err));

      // Open URL in new window immediately for smooth UX
      if (academy.homepage_url) {
        window.open(academy.homepage_url, '_blank');
      } else {
        showToast('공식 홈페이지 주소가 등록되지 않았습니다.');
      }
    } catch (error) {
      console.error('Selection logging failed:', error);
    }
  };

  // 7. Share Academy Logic (Clipboard fallback)
  const handleShare = async (e: React.MouseEvent, academy: Academy) => {
    e.stopPropagation(); // Avoid triggering parent click
    const shareText = `[학원 추천] ${academy.name}\n대상: ${academy.target} / 과목: ${academy.category}\n거리: 내 주변 ${academy.distance?.toFixed(1)}km 반경\n홈페이지: ${academy.homepage_url}`;

    // 1. Try KakaoTalk Share if initialized
    const kakao = (window as any).Kakao;
    if (kakao && kakao.isInitialized && kakao.isInitialized()) {
      try {
        kakao.Link.sendDefault({
          objectType: 'feed',
          content: {
            title: academy.name,
            description: `${academy.target} 대상 | ${academy.category} 과목\n내 주변 ${academy.distance?.toFixed(1)}km 반경 내 추천 학원`,
            imageUrl: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=400&q=80', // generic school/book image
            link: {
              mobileWebUrl: academy.homepage_url,
              webUrl: academy.homepage_url,
            },
          },
          buttons: [
            {
              title: '홈페이지 방문하기',
              link: {
                mobileWebUrl: academy.homepage_url,
                webUrl: academy.homepage_url,
              },
            },
          ],
        });
        showToast('카카오톡으로 공유 창을 열었습니다.');
        return;
      } catch (err) {
        console.warn('Kakao Link API call failed:', err);
      }
    }

    // 2. Clipboard Fallback
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
        showToast('학원 정보가 클립보드에 복사되었습니다.');
      } else {
        // Fallback input method
        const textarea = document.createElement('textarea');
        textarea.value = shareText;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast('학원 정보가 복사되었습니다.');
      }
    } catch (err) {
      console.error('Clipboard copy failed:', err);
      showToast('공유 링크 복사에 실패했습니다.');
    }
  };

  // 8. Handle logout action
  const handleLogout = async () => {
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (res.ok) {
        showToast('로그아웃 되었습니다.');
        router.push('/login');
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-slate-100">
        <p className="text-sm font-medium animate-pulse">{t('로딩 중...')}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* 1. Header (Navbar) */}
      <header className="z-20 h-16 shrink-0 flex items-center justify-between px-6 border-b border-white/5 bg-slate-900/60 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
            <svg
              className="w-4 h-4 text-white"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
              />
            </svg>
          </div>
          <span className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-100 to-indigo-200">
            {t('클래스파인')}</span>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 border border-white/5">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
            <span>
              {user.name} ({user.role})
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="text-xs font-medium text-slate-400 hover:text-slate-200 py-1.5 px-3 rounded-lg hover:bg-white/5 transition-all cursor-pointer"
          >
            {t('로그아웃')}</button>
        </div>
      </header>

      {/* 2. Main content area (Split layout) */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* Left Side: Recommendations and Filter */}
        <section className="w-full lg:w-[460px] shrink-0 flex flex-col border-r border-white/5 bg-slate-950/80 backdrop-blur-md overflow-hidden h-1/2 lg:h-full z-10 shadow-lg">
          {/* Header & Filter Controls */}
          <div className="p-5 border-b border-white/5 bg-slate-900/30">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-200">{t('내 주변 학원 추천')}</h2>
              {isLocationFallback && (
                <span className="text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded">
                  {t('임시 위치(강남)')}</span>
              )}
            </div>

            {/* Filter Pills */}
            <div className="space-y-3">
              {/* Target Class Filter */}
              <div>
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                  {t('학년 구분')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {['전체', '초등', '중등', '고등'].map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setSelectedTarget(tab)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                        selectedTarget === tab
                          ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-200'
                          : 'bg-white/5 border-white/5 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category Filter */}
              <div>
                <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
                  {t('과목 분야')}</span>
                <div className="flex flex-wrap gap-1.5">
                  {['전체', '국어', '수학', '영어', '과학', '예체능'].map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-200'
                          : 'bg-white/5 border-white/5 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Search Radius Info */}
            <div className="mt-4 flex items-center justify-between text-[11px] text-slate-500">
              <span>{t('검색 반경:')}<strong className="text-slate-400">{currentRadius === 99999 ? '전국' : `${currentRadius}km`}</strong></span>
              <span>{t('추천 개수:')}<strong className="text-slate-400">{filteredAcademies.length}{t('개')}</strong></span>
            </div>
          </div>

          {/* Scrolling Recommendation Card List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
            {loading ? (
              // Loading Skeletons
              Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="p-5 rounded-2xl border border-white/5 bg-white/5 animate-pulse h-28"
                />
              ))
            ) : filteredAcademies.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <svg
                  className="w-10 h-10 text-slate-600 mb-3"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.5"
                    d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="text-sm font-semibold text-slate-400">{t('학원을 찾지 못했습니다.')}</p>
                <p className="text-xs text-slate-500 mt-1">{t('필터 조건을 완화해 보거나 반경을 넓혀 보세요.')}</p>
              </div>
            ) : (
              // Academy List
              filteredAcademies.map((ac) => {
                const cardStyle = ac.is_premium
                  ? 'border-amber-500/25 bg-gradient-to-tr from-amber-500/5 to-slate-900/60 hover:border-amber-500/40 hover:shadow-amber-500/5 shadow-[0_0_15px_rgba(245,158,11,0.02)]'
                  : 'border-white/5 bg-slate-900/40 hover:border-indigo-500/20 hover:shadow-indigo-500/2 shadow-sm';

                return (
                  <div
                    key={ac.academy_id}
                    onClick={() => handleAcademySelect(ac)}
                    className={`relative p-5 rounded-2xl border transition-all duration-300 hover:scale-[1.01] flex flex-col justify-between cursor-pointer group ${cardStyle}`}
                  >
                    {/* Membership Badge */}
                    {ac.is_premium && (
                      <span className="absolute top-4 right-4 flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                        {t('★ 추천 학원')}</span>
                    )}

                    <div>
                      {/* Targets & Course Category */}
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {ac.target}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300">
                          {ac.category}
                        </span>
                      </div>

                      {/* Academy Name */}
                      <h3 className="text-sm font-bold text-slate-100 group-hover:text-indigo-300 transition-colors tracking-tight">
                        {ac.name}
                      </h3>
                    </div>

                    {/* Footer Actions */}
                    <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
                      {/* Distance */}
                      <span className="text-xs font-semibold text-slate-500">
                        {t('내 위치에서')}{' '}
                        <strong className="text-indigo-400 font-bold">
                          {ac.distance?.toFixed(1)}km
                        </strong>
                      </span>

                      {/* Share & Move */}
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => handleShare(e, ac)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-indigo-500/20 hover:text-indigo-300 border border-white/5 text-slate-400 transition-all cursor-pointer"
                          title={t('학부모/학생에게 공유하기')}
                        >
                          <svg
                            className="w-4 h-4"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M8.684 10.742l4.884-2.441m0 7.398l-4.884-2.441m5.917-4.957a3 3 0 11-6 0 3 3 0 016 0zm-6 8a3 3 0 11-6 0 3 3 0 016 0zm6-8a3 3 0 11-6 0 3 3 0 016 0z"
                            />
                          </svg>
                        </button>
                        <span className="text-[10px] font-bold text-indigo-400 group-hover:translate-x-1 duration-300 flex items-center gap-0.5">
                          {t('방문하기')}<svg
                            className="w-3 h-3"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2.5"
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right Side: Map Container */}
        <section className="flex-1 h-1/2 lg:h-full relative overflow-hidden bg-slate-950">
          {mapError ? (
            // Error Placeholder for API Key Not Configured
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-900/50">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 animate-bounce">
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <h3 className="text-base font-bold text-slate-200">{t('Google Maps API 키가 설정되지 않음')}</h3>
              <p className="text-xs text-slate-500 mt-2 max-w-sm">
                {t('개발자 콘솔에서 발급받은 API 키를')}<code>.env.local</code> {t('파일의')}{' '}
                <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> {t('변수에 기입해 주세요. 지도 마커 연동 외의 다른 추천 및 로그 기능은 여전히 사용 가능합니다.')}</p>
            </div>
          ) : (
            // Google Map element
            <div ref={mapRef} className="w-full h-full" />
          )}

          {/* Loading Layer for Map */}
          {loading && !mapError && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/70">
              <div className="flex flex-col items-center gap-3">
                <div className="relative w-10 h-10">
                  <div className="absolute inset-0 rounded-full border-4 border-indigo-500/10" />
                  <div className="absolute inset-0 rounded-full border-4 border-t-indigo-500 animate-spin" />
                </div>
                <span className="text-xs text-indigo-300 font-semibold tracking-wider animate-pulse">
                  {t('지도를 로딩하고 있습니다...')}</span>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* 3. Toast Notifications */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-xl border border-indigo-500/20 bg-slate-900/90 text-indigo-200 text-xs font-semibold shadow-2xl backdrop-blur-md animate-fade-in flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
