# C-A2 구현 및 검증 보고서

## 1. 작업 번호별 대비 표

| 작업 번호 | 항목 | 계획 내용 | 구현 내용 및 결과 | 상태 |
|---|---|---|---|---|
| 1 | `entityQuery.ts` | `listEntity(db, cc, entity, { limit, cursor })`, `getEntity(db, cc, entity, id)`, `encodeCursor`, `decodeCursor`, `isValidDocId` | `src/lib/publicApi/entityQuery.ts` 구현. base64url 커서 및 ID 유효성 검사, collectionGroup 경로 6단계 필터링 및 is_deleted 제외 완료 | 완료 |
| 2 | 목록·단건 라우트(GET) | 엔터티 확인 → 파라미터 검증 → `verifyApiKey` → 조회 → `toApiObject` → 응답 헤더 | `src/app/api/v1/[entity]/route.ts` 및 `[id]/route.ts` 구현. 200줄 이하 엄수, rate limit 및 no-store 헤더 적용 완료 | 완료 |
| 3 | 접속기록 / 사용량 | `clients` 조회 시 `writeEvent` 1회, `INSUFFICIENT_SCOPE` 403 시 접속기록 1건, `queueUsageStamp` 1회, `scheduleApiKeyUsage` reads 반영 | `src/lib/audit/accessLogScope.ts`에 `/api/v1/clients` 등록, 라우트에서 `writeEvent` 및 `queueUsageStamp`, `scheduleApiKeyUsage` 완벽 연동 | 완료 |
| 4 | 모듈 게이트 | `apiModuleGate.ts`에 `'/api/v1': 'EXEMPT'` 1줄 추가 | `src/lib/subscription/apiModuleGate.ts`에 `'/api/v1': 'EXEMPT'` 추가 및 커버리지 테스트 통과 | 완료 |

## 2. 변형 입력 테스트 이름

- `GET /api/v1/[entity]` (`src/app/api/v1/[entity]/route.test.ts`)
  - `/api/v1/users -> 404, get 0`
  - `limit invalid inputs (0, 101, -1, 1.5, abc, empty) -> 400, get 0`
  - `updated_since -> 400 UNKNOWN_PARAM`
  - `cursor invalid (broken base64, dot-dot, slash, other company) -> 400`
  - `pagination: limit items -> next_cursor exists, less than limit -> null`
  - `sensitive fields omitted and required response headers present`
- `GET /api/v1/[entity]/[id]` (`src/app/api/v1/[entity]/[id]/route.test.ts`)
  - `invalid ID patterns (a/b, .., __x__, 201 chars, items without ~) -> 400 INVALID_ID, get 0`
  - `non-existent document or different company id -> 404`
  - `deleted document -> 404`
  - `valid item lookup by listId~itemId -> 200 with formatted data and headers`
- `v1AccessLog` (`src/lib/publicApi/v1AccessLog.test.ts`)
  - `successful clients query logs writeEvent with subjects and count, while items logs 0 writeEvent`
  - `clients 403 INSUFFICIENT_SCOPE logs writeEvent with r=INSUFFICIENT_SCOPE and 0 other writes`
  - `usage reads equals scanned (empty result is 1) and calls queueUsageStamp once`
- `entityQuery` (`src/lib/publicApi/entityQuery.test.ts`)
  - `encodeCursor and decodeCursor work for general entities`
  - `decodeCursor rejects broken base64 or illegal chars`
  - `decodeCursor validates item cursor path rules`
  - `isValidDocId validates IDs according to rules`
  - `listEntity filters is_deleted and returns cursor when limit matches`
  - `listEntity for items excludes non-matching path but counts them in scanned`
  - `getEntity retrieves document and respects is_deleted and company_code`

## 3. verify 끝 10줄

```text
 Test Files  8 passed (8)
      Tests  71 passed (71)
   Start at  15:59:55
   Duration  966ms (transform 340ms, setup 0ms, import 2.43s, tests 150ms, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
