---
trigger: always_on
---

# Firestore, Firebase & Backend Integrity Rules

## 1. 핵심 비즈니스 로직 API-First 원칙
- 재고 증감, 결제 내역 갱신, 회계 전표 작성, 권한 변경 등 시스템 무결성이 필요한 모든 데이터 변동은 클라이언트 측 Firestore SDK에서 직접 `setDoc`/`updateDoc` 하지 않습니다.
- 반드시 Next.js API Routes (`/api/...`)를 생성하고 `firebase-admin`을 활용해 서버 사이드에서 토큰 검증, 권한 체크, 원자적 트랜잭션을 수행합니다.

## 2. Firestore Security Rules 정규식 & RBAC 검증
- Security Rules에서 컬렉션 경로 및 문서 ID 형식을 정규식 기반으로 엄격히 검증합니다.
- 본사(HQ) 및 지점(Branch) 테넌트 격리 로직이 rules 레벨에서 빈틈없이 방어되어야 합니다.

## 3. onSnapshot 실시간 구독 생명주기 Cleanup
- React 컴포넌트나 커스텀 훅에서 `onSnapshot`을 구독할 경우, 반드시 `useEffect`의 return 클린업 함수에서 `unsubscribe()`를 호출하여 메모리 누수를 원천 차단합니다.

## 4. PWA IndexedDB 오프라인 캐시 보존
- 브라우저 환경에서만 오프라인 영속성(`enableMultiTabIndexedDbPersistence`)을 활성화하고, SSR/서버 환경 충돌을 방지합니다.
