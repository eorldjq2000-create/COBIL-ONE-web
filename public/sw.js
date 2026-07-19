const CACHE_NAME = 'cobil-one-cache-v1.1';
const ASSETS_TO_CACHE = [
  '/',
  '/manifest.json',
  '/logo.png',
  '/logo_transparent.png',
  '/logo_transparent_white.png',
  '/icon-192x192.png',
  '/icon-512x512.png',
  '/favicon.ico',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE).catch(err => {
        console.warn('Failed to pre-cache some assets:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // GET 요청 및 자사 도메인 요청만 캐싱 대상
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) {
    return;
  }

  const url = new URL(event.request.url);

  // API 요청, Next.js RSC 및 prefetch 요청, Firebase 관련 네트워크, 핫 리로딩 등 특수 경로 제외
  if (
    url.pathname.startsWith('/api') || 
    url.pathname.startsWith('/_next/webpack-hmr') ||
    url.searchParams.has('_rsc') ||
    event.request.headers.has('rsc') ||
    event.request.headers.has('next-router-prefetch') ||
    event.request.headers.has('next-router-state-tree') ||
    url.host.includes('googleapis.com') || 
    url.host.includes('firebase')
  ) {
    return;
  }

  // Network-First 전략: 네트워크 요청을 우선 시도하고, 실패 시 캐시에서 제공
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          // 만약 페이지 탐색(navigation) 요청이 오프라인으로 실패한 경우, 루트(/) 페이지를 반환하여 SPA 구동 시도
          if (event.request.mode === 'navigate') {
            return caches.match('/').then((rootResponse) => {
              return rootResponse || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
            });
          }
          return new Response('', { status: 503, statusText: 'Service Unavailable' });
        });
      })
  );
});

