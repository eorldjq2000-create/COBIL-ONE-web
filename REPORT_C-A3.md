# REPORT C-A3

## 1. 작업 번호별 대비 표

| 작업 항목 | 요구 사항 | 구현 상태 | 관련 파일 |
|---|---|---|---|
| 공통 조건 (§2.8, §3.10) | `verifyUser`, 대표 전용(`role==='master' \|\| rank==='대표'`), 토큰에서만 회사코드 추출, 출처 검사(`isAllowedOrigin`), 엄격 본문(모르는 키 400), `Cache-Control: no-store`, 레이트리밋 `apikeys:`+cc 20/600 | 완료 | `src/app/api/settings/api-keys/route.ts`, `src/app/api/settings/api-keys/[id]/route.ts`, `src/lib/publicApi/apiKeyAdmin.ts` |
| GET /api/settings/api-keys | 키 목록(이름, prefix, last4, 범위, 생성일, 만료일, 폐기 여부, 마지막 사용, 오늘 요청·읽기) + 유효 한도 + 스위치·요금제 상태. 스위치 꺼져도 목록 조회 가능. hash/token 제외, 날짜 바뀐 usage 0 | 완료 | `src/app/api/settings/api-keys/route.ts`, `src/lib/publicApi/apiKeyAdmin.ts` |
| POST /api/settings/api-keys | `{name, scopes, expires_in_days: 30\|90\|365}`: 킬스위치(503) → 유료 플랜(403) → 트랜잭션(tx.get → 활성키 < 한도 → tx.create). 응답 `{key, token}`. 문서/WORM에 토큰·hash 미저장 | 완료 | `src/app/api/settings/api-keys/route.ts`, `src/lib/publicApi/apiKeyAdmin.ts` |
| DELETE /api/settings/api-keys/[id] | 폐기 트랜잭션: get → 회사 확인(타사 404) → update. 이미 폐기된 키면 200 `{already_revoked:true}` 쓰기 0. WORM `DELETE` | 완료 | `src/app/api/settings/api-keys/[id]/route.ts`, `src/lib/publicApi/apiKeyAdmin.ts` |
| WORM 감사 기록 | `CREATE`·`DELETE` / `PUBLIC_API_KEY`. after_state는 `{name,scopes,expires_at}`만 담음. 토큰·hash 미포함 | 완료 | `src/lib/publicApi/apiKeyAdmin.ts` |

## 2. 변형 입력 테스트 목록

- **사원·부장 → 403, 쓰기 0**: `사원·부장 → 403, 쓰기 0` (`src/app/api/settings/api-keys/route.test.ts`, `src/app/api/settings/api-keys/[id]/route.test.ts`)
- **출처 불일치 → 403, 쓰기 0**: `출처 불일치 → 403, 쓰기 0` (`src/app/api/settings/api-keys/route.test.ts`, `src/app/api/settings/api-keys/[id]/route.test.ts`)
- **체험 → 403 PLAN_REQUIRED, 쓰기 0**: `체험 → 403 PLAN_REQUIRED, 쓰기 0` (`src/lib/publicApi/apiKeyAdmin.test.ts`, `src/app/api/settings/api-keys/route.test.ts`)
- **스위치 꺼짐 → 503, 쓰기 0**: `스위치 꺼짐 → 503, 쓰기 0` (`src/lib/publicApi/apiKeyAdmin.test.ts`, `src/app/api/settings/api-keys/route.test.ts`)
- **name이 ''·41자·숫자 → 400**: `name이 ''·41자·숫자 → 400 (유효성 검사 실패)`, `name이 빈문자열·41자·숫자 → 400`
- **scopes가 []·모르는 값·중복·문자열 → 400**: `scopes가 []·모르는 값·중복·문자열 → 400 (유효성 검사 실패)`, `scopes가 빈배열·모르는값·중복·문자열 → 400`
- **expires 45·730·없음 → 400**: `expires 45·730·없음 → 400 (유효성 검사 실패)`, `expires 45·730·없음 및 모르는 키 → 400`
- **모르는 키 → 400**: `모르는 키 → 400 (유효성 검사 실패)`, `expires 45·730·없음 및 모르는 키 → 400`
- **활성 2개 → 409 KEY_LIMIT_REACHED, 쓰기 0(폐기·만료 키는 세지 않음)**: `활성 2개 → 409 KEY_LIMIT_REACHED, 쓰기 0(폐기·만료 키는 세지 않음)`
- **성공 → 토큰 정규식 일치, hash = sha256(토큰), 문서/WORM에 토큰·secret·hash 없음, no-store**: `성공 → 토큰 정규식 검증, hash sha256 일치, 문서에 토큰/secret 없음, no-store 헤더, WORM 인자에 토큰/hash 없음`
- **GET 응답에 hash·token 없고, 날짜 바뀐 usage 0**: `GET 응답에 hash·token이 없고, 날짜가 바뀐 usage는 0으로 보인다`
- **다른 회사 키 DELETE → 404, 쓰기 0**: `다른 회사 키 DELETE → 404, 쓰기 0`
- **이미 폐기됨 → 200 already_revoked, 쓰기 0**: `이미 폐기됨 → 200 already_revoked, 쓰기 0`

## 3. verify 실제 출력 (끝 10줄)

```
 Test Files  3 passed (3)
      Tests  25 passed (25)
   Start at  16:03:24
   Duration  1.29s (transform 175ms, setup 0ms, import 2.57s, tests 33ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
