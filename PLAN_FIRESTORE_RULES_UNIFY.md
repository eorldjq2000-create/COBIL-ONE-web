# firestore.rules 통합 (MY-DB ↔ COBIL-admin 단일 정본화)

## 배경
MY-DB와 COBIL-admin은 같은 라이브 Firestore 프로젝트(`my-db-e82f3`, 양쪽 `.firebaserc`로 확인됨)를 쓰는데, 각 저장소가 서로 다른 `firestore.rules` 파일을 독립적으로 갖고 있었다. Firestore는 프로젝트당 활성 규칙 문서가 1개뿐이라, 배포 시점에 따라 실제 라이브 규칙이 완전히 달라지는 상태였다.

두 파일을 diff한 결과, COBIL-admin 쪽은 API-First 전환 이전의 훨씬 오래된/느슨한 버전으로 확인됨 — 여러 비즈니스 컬렉션(Quotes, Shipments, Sales, Tasks 등)에 대해 `getPermissionLevel() >= 3`이면 클라이언트 직접 write를 허용하고 있는데, MY-DB 쪽은 이미 이런 컬렉션들을 `allow write: if false`(API-First, 서버 Admin SDK 전용)로 강화해놓은 상태다. COBIL-admin 쪽 파일에는 오늘 만든 QMS(`qms_ncrs`, `qms_capas` 등)와 WORM 감사로그(`AuditLogs`) 규칙도 아예 없다.

## 방침
MY-DB의 `firestore.rules`를 정본(canonical)으로 삼는다 — 더 최신(2026-08-19 최종 수정), 더 포괄적, API-First 원칙에 부합.

COBIL-admin에만 있고 MY-DB에는 없는 컬렉션 2개를 확인함(둘 다 이미 API-First 준수, `allow write: if false`):
- `InboundOrders` (COBIL-admin\firestore.rules:427-430)
- `InventoryAuditDrafts` (COBIL-admin\firestore.rules:439-442)

이 2개는 MY-DB 코드(`src/app/[lang]/orders/inbound/`, `src/services/scm/scm-actions/inventory-audits.ts`, `src/hooks/useInventoryAudit.ts` 등)에서 실제로 사용 중인 컬렉션인데 MY-DB의 rules 파일에서 누락되어 있었다 — 의도적 제외가 아니라 실수로 보임. 반드시 병합에 포함시켜야 한다.

## 작업 내용

1. **MY-DB\firestore.rules**에 위 2개 블록을 추가한다. 삽입 위치는 기존 SCM/물류 모듈 섹션(Shipments/Returns 근처)이 적절함. 규칙 내용은 COBIL-admin 원본 그대로 가져온다(수정하지 않음):
   ```
   match /InboundOrders/{docId} {
     allow read: if isAuthenticated() && belongsToCompany(companyCode) && hasBranchAccess(resource.data.get('branch_id', null));
     allow write: if false; // FaaS 백엔드 전용 격리
   }

   match /InventoryAuditDrafts/{docId} {
     allow read: if isAuthenticated() && belongsToCompany(companyCode) && hasBranchAccess(resource.data.get('branch_id', null));
     allow write: if false; // FaaS 백엔드 전용 격리
   }
   ```
   (단, `hasBranchAccess`, `belongsToCompany` 등 헬퍼 함수가 이미 MY-DB\firestore.rules에 정의되어 있는지 먼저 확인하고 삽입할 것 — 있으면 그대로 재사용, 이름이 다르면 맞춰서 조정)

2. 병합이 끝난 **MY-DB\firestore.rules 최종본을 COBIL-admin\firestore.rules에 그대로 복사**한다(내용 100% 동일하게 만든다). COBIL-admin 쪽 회사 코드(companyCode) 변수명이나 헬퍼 함수 이름이 MY-DB와 다르면 안 되므로, 혹시 문법적으로 다른 함수 시그니처를 쓰는 곳이 없는지 확인 후 그대로 덮어쓴다.

3. 두 파일이 100% 동일한 내용인지 diff로 최종 확인한다 (`diff MY-DB/firestore.rules COBIL-admin/firestore.rules` 결과가 빈 값이어야 함).

## 절대 하지 말 것
- **Firebase에 실제 배포하지 않는다** (`firebase deploy --only firestore:rules` 실행 금지). 이 계획은 로컬 파일 병합/커밋까지만이고, 실제 라이브 배포는 사용자의 별도 명시적 승인을 받은 뒤 진행한다.
- 기존 MY-DB 규칙의 다른 로직(API-First `write: if false` 블록들, RBAC 체크 등)을 변경하지 않는다 — 순수하게 COBIL-admin에서 빠진 2개 컬렉션만 추가하는 작업이다.
- COBIL-admin 저장소의 다른 코드(rules 이외)는 건드리지 않는다.

## 완료 기준
- MY-DB\firestore.rules에 InboundOrders, InventoryAuditDrafts 규칙 추가됨
- COBIL-admin\firestore.rules가 MY-DB\firestore.rules와 100% 동일해짐 (diff 결과 없음)
- 두 저장소 모두에서 각각 로컬 커밋 (원격 push는 하지 않음, 별도 승인 대기)
