---
trigger: model_decision
description: "기능 플래그(Feature Flag) 추가·변경, 미완성 기능의 Fallback UI 설계가 필요할 때"
---

## 기능 플래그(Feature Flag) 통제 및 Fallback UI 원칙 (Feature Flag Control Rule)
- **원칙**: 앞으로 백엔드 API 연동이 완전히 끝나지 않은 기능(예: 서드파티 스크래핑, 준비 중인 모듈 등)을 프론트엔드나 랜딩페이지에 구현할 때는 절대로 하드코딩된 완성형 문구를 노출해서는 안 됩니다.
- **구현 표준**: 반드시 Firestore SystemSettings/FeatureFlags 문서를 구독(또는 API 폴링)하여, 해당 플래그 값이 켜져 있을 때만 완성형 문구를 노출하고, 꺼져 있을 때(alse 또는 누락 시)는 수동 대체재(Fallback)가 있음을 명확히 안내하는 우회 문구(예: 수동 엑셀 업로드 지원, API 준비 중)가 렌더링되도록 동적 아키텍처(Dynamic Text Switching)를 구현해야 합니다.
