---
name: Next.js App Router 성능 최적화 규격
description: Server/Client Component 경계를 올바르게 나누고 dynamic import를 적용하여 번들 크기를 줄이고 로딩 성능을 최적화하는 규칙입니다.
---

# Next.js App Router 성능 최적화 규격 (Next.js App Router Optimization)

이 스킬은 Next.js App Router 환경에서 불필요한 클라이언트 번들 증가를 막고, 첫 화면 페이지 렌더링 속도와 자원 효율을 극대화하기 위한 성능 튜닝 표준 가이드라인입니다.

---

## 1. Server 및 Client Component 구분과 경계 분리
* 가능한 한 모든 데이터 Fetching과 무거운 정적 레이아웃은 **Server Component**에서 처리하여 클라이언트로 내려가는 Javascript 번들 크기를 최소화합니다.
* 상호작용(이벤트 리스너, React State/Hook 등)이 필요한 말단 컴포넌트만 `use client` 지시어를 붙여 **Client Component**로 쪼개어 포함시킵니다.
* **Server Component** 내부의 훅이나 비동기 쿼리 로드는 `Suspense` 바운더리로 감싸 사용자가 뼈대(Skeleton) UI를 먼저 볼 수 있게 설계하여 사용자 경험을 보호합니다.

---

## 2. Dynamic Import (코드 분할) 및 지연 로딩
* 특정 탭이나 모달이 활성화되었을 때만 렌더링되는 무거운 서드파티 라이브러리(예: `xlsx`를 사용하는 급여명세서 뷰어, `recharts` 차트, PDF 뷰어 등)는 페이지 초기 진입 시 로딩하지 않습니다.
* `next/dynamic` 또는 dynamic import를 사용하여 필요한 시점에만 모듈을 네트워크에서 로드(Lazy Loading)하도록 강제합니다.

```typescript
// ❌ 잘못된 예 (초기 로딩 시 무거운 라이브러리가 함께 번들링됨)
import HeavyChartComponent from '@/components/HeavyChartComponent';

//  올바른 예 (차트가 필요한 시점에만 비동기 로드됨)
import dynamic from 'next/dynamic';
const HeavyChartComponent = dynamic(() => import('@/components/HeavyChartComponent'), {
  ssr: false,
  loading: () => <div className="animate-pulse bg-neutral-100 h-64 rounded-xl" />
});
```
