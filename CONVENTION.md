# COBIL-ONE Naming Convention Standard

본 문서는 COBIL-ONE 프로젝트(MY-DB, COBIL-admin 등)의 전사 네이밍 표준을 정의합니다.
향후 모든 개발자와 AI 에이전트는 코드 작성 시 이 규격을 최우선으로 준수해야 합니다.

## 1. Data Layer (데이터 통신 및 DB 스키마)
**규칙:** 반드시 `snake_case` (스네이크 케이스) 사용

Firestore DB 필드명, API의 Request Payload, Response 데이터, 그리고 이를 타입스크립트로 정의하는 Interface(DTO)는 **예외 없이 스네이크 케이스**를 사용합니다.

- ❌ 금지: `companyCode`, `userId`, `createdAt`, `updatedAt`, `isDeleted`
- ✅ 허용: `company_code`, `user_id`, `created_at`, `updated_at`, `is_deleted`

> **이유:** Firestore에 이미 수백만 건의 스네이크 케이스 데이터가 누적되어 있으며, 프론트엔드와 백엔드 간에 데이터를 매핑(Mapping)하는 불필요한 비용과 휴먼 에러(오타)를 원천 차단하기 위함입니다.

## 2. UI Layer (프론트엔드 상태 및 이벤트)
**규칙:** 기존 React 관례에 따라 `camelCase` (카멜 케이스) 사용

DB와 무관하게 프론트엔드 내에서만 소비되는 컴포넌트 내부 상태(State), 이벤트 핸들러(Handler), DOM Ref 등은 기존 관례를 따릅니다.

- ✅ 허용: `isModalOpen`, `handleClick`, `inputRef`, `isLoading`

## 3. 강력한 경고 (Strict Enforcement)
프로젝트 내부에 `.eslintrc.json`의 `no-restricted-syntax` 규칙과 `Husky`가 세팅되어 있습니다.
만약 코드 내에 `companyCode` 등의 금지어가 하드코딩될 경우, Git Commit 단계에서 ESlint 에러와 함께 강제로 커밋이 차단(Abort)됩니다.
