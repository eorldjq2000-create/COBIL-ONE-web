'use client';

import { useEffect, useRef } from 'react';
import { setOptions, importLibrary } from '@googlemaps/js-api-loader';
import { Academy } from '@/hooks/useMainDashboard';

interface GoogleMapViewProps {
  userCoords: { lat: number; lng: number } | null;
  loading: boolean;
  filteredAcademies: Academy[];
  mapError: string | null;
  setMapError: (err: string | null) => void;
  onAcademySelect: (academy: Academy) => void;
}

export default function GoogleMapView({
  userCoords,
  loading,
  filteredAcademies,
  mapError,
  setMapError,
  onAcademySelect
}: GoogleMapViewProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);

  useEffect(() => {
    if (!userCoords || loading) return;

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

      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new google.maps.Map(mapRef.current, {
          center: userCoords,
          zoom: 14,
          mapId: 'DEMO_MAP_ID',
          fullscreenControl: false,
          streetViewControl: false,
          mapTypeControl: false,
        });
      } else {
        mapInstanceRef.current.setCenter(userCoords);
      }

      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];

      const map = mapInstanceRef.current;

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

      filteredAcademies.forEach((ac) => {
        const marker = new google.maps.Marker({
          position: { lat: ac.lat, lng: ac.lng },
          map,
          title: ac.name,
          icon: ac.is_premium
            ? {
                path: 'M12 .587l3.668 7.431 8.2 1.191-5.934 5.784 1.4 8.168L12 18.896l-7.334 3.857 1.4-8.168L.133 9.409l8.2-1.191L12 .587z',
                fillColor: '#F59E0B',
                fillOpacity: 1,
                strokeColor: '#D97706',
                strokeWeight: 1.5,
                scale: 1,
                anchor: new google.maps.Point(12, 12),
              }
            : {
                path: google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
                fillColor: '#3B82F6',
                fillOpacity: 1,
                strokeColor: '#1D4ED8',
                strokeWeight: 1,
                scale: 5,
              },
        });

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

          setTimeout(() => {
            const btn = document.getElementById(`infowindow-btn-${ac.academy_id}`);
            if (btn) {
              btn.addEventListener('click', () => onAcademySelect(ac));
            }
          }, 100);
        });

        markersRef.current.push(marker);
      });
    }).catch((err) => {
      console.error('Google Maps Loader error:', err);
      setMapError('Google Maps API를 로드하는 중 오류가 발생했습니다.');
    });
  }, [userCoords, loading, filteredAcademies, setMapError, onAcademySelect]);

  return (
    <div className="relative w-full h-[380px] md:h-[450px] bg-slate-100 rounded-3xl overflow-hidden border border-slate-200/80 shadow-inner">
      {mapError ? (
        <div className="w-full h-full p-6 flex flex-col justify-center items-center text-center bg-rose-50 text-rose-700">
          <svg className="w-10 h-10 mb-3 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <p className="text-sm font-semibold max-w-lg leading-relaxed">{mapError}</p>
        </div>
      ) : (
        <div ref={mapRef} className="w-full h-full" />
      )}
    </div>
  );
}
