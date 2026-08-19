'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { useLanguage } from "@/contexts/LanguageContext";
import { useMainDashboard, Academy } from "@/hooks/useMainDashboard";
import MainHeader from "./MainHeader";
import AcademyFilterSection from "./AcademyFilterSection";
import AcademyListSection from "./AcademyListSection";

const GoogleMapView = dynamic(() => import("@/components/main/GoogleMapView"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-80 bg-neutral-100 dark:bg-neutral-900 rounded-2xl animate-pulse flex items-center justify-center text-sm text-neutral-400">
      지도를 불러오는 중...
    </div>
  ),
});

export default function MainDashboardClient() {
  const { t } = useLanguage();
  const {
    user,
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
  } = useMainDashboard();

  const handleAcademySelect = async (academy: Academy) => {
    showToast(`${academy.name} 로그를 기록하고 홈페이지로 이동합니다.`);

    try {
      fetch('/api/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ academy_id: academy.academy_id }),
      }).catch((err) => console.error('Silent log error:', err));

      if (academy.homepage_url) {
        window.open(academy.homepage_url, '_blank');
      } else {
        showToast('공식 홈페이지 주소가 등록되지 않았습니다.');
      }
    } catch (error) {
      console.error('Selection logging failed:', error);
    }
  };

  const handleShare = async (e: React.MouseEvent, academy: Academy) => {
    e.stopPropagation();
    const shareText = `[학원 추천] ${academy.name}\n대상: ${academy.target} / 과목: ${academy.category}\n거리: 내 주변 ${academy.distance?.toFixed(1)}km 반경\n홈페이지: ${academy.homepage_url}`;

    const kakao = (window as any).Kakao;
    if (kakao && kakao.isInitialized && kakao.isInitialized()) {
      try {
        kakao.Link.sendDefault({
          objectType: 'feed',
          content: {
            title: academy.name,
            description: `${academy.target} 대상 | ${academy.category} 과목\n내 주변 ${academy.distance?.toFixed(1)}km 반경 내 추천 학원`,
            imageUrl: 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=400&q=80',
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

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareText);
        showToast('학원 정보가 클립보드에 복사되었습니다.');
      } else {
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

  const handleLogout = async () => {
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (res.ok) {
        showToast('로그아웃 되었습니다.');
        window.location.href = '/login';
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
      <MainHeader
        userName={user.name}
        userRole={user.role}
        onLogout={handleLogout}
      />

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        <section className="w-full lg:w-[460px] shrink-0 flex flex-col border-r border-white/5 bg-slate-950/80 backdrop-blur-md overflow-hidden h-1/2 lg:h-full z-10 shadow-lg">
          <AcademyFilterSection
            isLocationFallback={isLocationFallback}
            selectedTarget={selectedTarget}
            setSelectedTarget={setSelectedTarget}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            currentRadius={currentRadius}
            filteredCount={filteredAcademies.length}
          />

          <AcademyListSection
            loading={loading}
            filteredAcademies={filteredAcademies}
            onSelectAcademy={handleAcademySelect}
            onShareAcademy={handleShare}
          />
        </section>

        <section className="flex-1 h-1/2 lg:h-full relative overflow-hidden bg-slate-950">
          <GoogleMapView
            userCoords={userCoords}
            loading={loading}
            filteredAcademies={filteredAcademies}
            mapError={mapError}
            setMapError={setMapError}
            onAcademySelect={handleAcademySelect}
          />
        </section>
      </main>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-xl border border-indigo-500/20 bg-slate-900/90 text-indigo-200 text-xs font-semibold shadow-2xl backdrop-blur-md animate-fade-in flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
