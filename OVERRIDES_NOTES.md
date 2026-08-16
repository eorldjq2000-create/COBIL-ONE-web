# Overrides Documentation & Exit Criteria

## 1. `jose: ^4.15.9`
- **목적**: 이전 보안 권고 조치로 적용된 JWT 라이브러리 버전 고정.
- **퇴출 조건**: 상위 종속 패키지들이 `jose` v4.15.9 이상을 기본으로 의존하게 될 때 제거 가능.

## 2. `firebase-admin -> uuid: 11.1.1`
- **목적**: `firebase-admin` -> `@google-cloud/storage` -> `teeny-request` 및 `gaxios`가 구버전 `uuid`(^9.0.0, ^9.0.1)를 끌어들여 발생하던 Moderate 취약점(GHSA-w5hq-g745-h8pq: buffer bounds check 결함)을 해결하기 위해 nested override로 패치 버전(`11.1.1`) 고정.
- **퇴출 조건**: `@google-cloud/storage` 및 `gaxios`/`teeny-request` 또는 `firebase-admin`이 자체 업데이트를 통해 `uuid >= 11.1.1`을 공식 종속성으로 채택하면 이 override는 안전하게 제거 가능.
