'use client';

import { useLanguage } from "@/contexts/LanguageContext";
import { useMainDashboard, Academy } from "@/hooks/useMainDashboard";
import GoogleMapView from "@/components/main/GoogleMapView";

export default function MainDashboard() {
  const { t } = useLanguage();
  const {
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
      <header className="z-20 h-16 shrink-0 flex items-center justify-between px-6 border-b border-white/5 bg-slate-900/60 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
            <svg
              className="w-4 h-4 text-white"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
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

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        <section className="w-full lg:w-[460px] shrink-0 flex flex-col border-r border-white/5 bg-slate-950/80 backdrop-blur-md overflow-hidden h-1/2 lg:h-full z-10 shadow-lg">
          <div className="p-5 border-b border-white/5 bg-slate-900/30">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-200">{t('내 주변 학원 추천')}</h2>
              {isLocationFallback && (
                <span className="text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded">
                  {t('임시 위치(강남)')}</span>
              )}
            </div>

            <div className="space-y-3">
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

            <div className="mt-4 flex items-center justify-between text-[11px] text-slate-500">
              <span>{t('검색 반경:')}<strong className="text-slate-400">{currentRadius === 99999 ? '전국' : `${currentRadius}km`}</strong></span>
              <span>{t('추천 개수:')}<strong className="text-slate-400">{filteredAcademies.length}{t('개')}</strong></span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
            {loading ? (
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
                    {ac.is_premium && (
                      <span className="absolute top-4 right-4 flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                        {t('★ 추천 학원')}</span>
                    )}

                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {ac.target}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300">
                          {ac.category}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-100 group-hover:text-indigo-300 transition-colors tracking-tight">
                        {ac.name}
                      </h3>
                    </div>

                    <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500">
                        {t('내 위치에서')}{' '}
                        <strong className="text-indigo-400 font-bold">
                          {ac.distance?.toFixed(1)}km
                        </strong>
                      </span>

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
