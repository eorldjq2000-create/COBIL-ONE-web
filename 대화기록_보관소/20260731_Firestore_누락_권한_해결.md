---
title: "Firestore 누락 컬렉션 10종 권한 해결 및 디버깅 로그"
date: "2026-07-31"
category: "backend-core"
project: "COBIL-ONE"
tags:
  - "role/backend-core"
  - "firestore"
  - "security-rules"
  - "permission-denied"
---

# 🔍 문제 상황
어드민(관리자페이지)에서 '데모 모드' 등 일부 기능을 활성화하려고 시도할 때, 또는 앱 전반에서 간헐적으로 에러가 발생함. 원인을 분석한 결과, 과거 새로운 기능(채용, 타임시트, 자산 관리 등)들이 프론트엔드와 API 단에 추가되는 동안, **중앙 권한 제어 장치인 `firestore.rules` 파일에 해당 컬렉션들에 대한 접근 권한(allow)이 등록되지 않아** Firestore가 클라이언트의 모든 접근을 차단(Permission Denied)하고 있었음.

# 💡 해결 결정 및 이유
프론트엔드 코드베이스(`MY-DB`와 `COBIL-admin`) 전체를 스캐닝하여 사용 중인 모든 `collection(...)` 경로를 추출.
이를 `firestore.rules`의 내용과 교차 검증(Cross-check)한 결과, 아래의 컬렉션들이 아예 규칙에서 누락되어 있음을 확인:
- **Companies 하위:** `CashFlows`, `Timesheets`, `JobTemplates`, `JobPostings`(+`Candidates`), `config`, `Sales`, `Notifications`, `Tasks`, `Equipments`, `SystemSettings`
- **Users 하위:** `Notifications`, `fcmTokens`
- **루트 및 기타:** `DocumentLocks`(+`Presences`), `SalesOrders/{docId}/Items`

이에 따라 프론트엔드에서 데이터를 정상적으로 조회하고 권한에 맞게 수정할 수 있도록, `isAuthenticated()`와 `belongsToCompany()` 기반의 보안 규칙을 양쪽 레포지토리의 `firestore.rules`에 모두 주입하고 클라우드에 배포함.

# 💻 주요 코드 변경점 (firestore.rules)
```javascript
// Companies 하위 권한 일괄 추가 (예시)
match /CashFlows/{docId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); }
match /Timesheets/{docId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); }
match /JobTemplates/{docId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); }
match /JobPostings/{docId} {
  allow read: if isAuthenticated() && belongsToCompany(companyCode);
  match /Candidates/{candId} { allow read: if isAuthenticated() && belongsToCompany(companyCode); }
}
// 그 외 config, Sales, Notifications, Tasks, Equipments, SystemSettings 등 누락분 복구 완료
```
*(`COBIL-admin` 쪽 룰에는 `getPermissionLevel() >= 3` 등 쓰기 권한도 함께 주입)*

---
🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]
