# [Phase 6] 코빌원 모바일 인프라 고도화 작업

- [x] 로컬 큐 스토리지 엔진 교체 (idb-keyval)
  - [x] `idb-keyval` 패키지 설치
  - [x] `src/hooks/useOfflineSyncQueue.ts` 파일의 localStorage를 비동기 idb-keyval 로직으로 리팩토링
- [x] 백엔드 서버리스 FCM 발송 트리거
  - [x] `firebase-admin` 패키지 설치
  - [x] `src/lib/firebaseAdmin.ts` 신규 생성
  - [x] `src/app/api/notifications/send/route.ts` API 라우트 생성 (Node.js 런타임 & sendEachForMulticast 적용)
- [x] iOS 전용 PWA 유도 UX (Apple 정책 우회)
  - [x] `src/components/PwaInstallPrompt.tsx` 컴포넌트 신규 제작 (iPadOS MacIntel 감지 포함)
  - [x] `src/components/MainLayout.tsx` (또는 대시보드)에 PwaInstallPrompt 주입