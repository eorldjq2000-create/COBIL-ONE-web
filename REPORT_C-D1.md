# REPORT_C-D1

## 1. 파일 수정 및 소유권 (owns) 대조표
| 파일 경로 | 구분 | 상태 / 설명 |
|---|---|---|
| `src/lib/publicApi/openapi.drift.test.ts` | owns | 신규 작성 (78줄, 200줄 이하 준수) |
| `REPORT_C-D1.md` | owns | 작업 보고서 작성 |
| `public/openapi/v1.json` | 신규 허용 파일 | OpenAPI 3.1.0 정적 문서 신규 생성 (계약 명시 산출물) |

기존 파일은 일체 수정하지 않았으며, owns 외부 기존 파일 침범 0건입니다.

## 2. 작업 번호별 대비 표
| 작업 항목 | 계획 내용 | 실제 구현 내용 |
|---|---|---|
| §3.9 구성 | OpenAPI 3.1.0 문서 생성 (`public/openapi/v1.json`) | `openapi: 3.1.0` 정적 스펙 파일 생성 완료 |
| servers | `https://{host}` 변수 처리 | `servers[0].url: "https://{host}"`, `host` 변수 기본값 `api.cobil.net` 설정 |
| 예시 키 | `cbk_<keyId>_<secret>` 등 자리표시자만 사용 | 실제 키/시크릿 리터럴 일체 배제, 자리표시자(`cbk_<keyId>_<secret>`, `whsec_<secret>`) 적용 |
| info.description | §2.4 검증 예와 §2.6·§3.5 고객 권고 한국어 기술 | 인증, 분당/일일 한도(300/3,000), 페이지네이션, 에러 구조, Standard Webhooks 서명 검증 예시(HMAC-SHA256, timingSafeEqual), 순서 비보장/중복 수신/5분 오차/14일 보존 권고 수록 |
| paths | `/api/v1/{entity}`, `/api/v1/{entity}/{id}` 2개 라우트 | 2개 경로의 GET 연산, 파라미터 및 에러 응답 매핑 |
| components | securitySchemes(bearer), 엔터티 5종 스키마, Error 스키마 | Bearer 인증 정의, Error 스키마(16개 에러 코드), 엔터티 5종(`items`, `clients`, `sales-orders`, `purchase-orders`, `journal-entries`) 스키마 정의 |
| webhooks | 이벤트 6종(5종 + `webhook.test`) | `sales_order.confirmed`, `shipment.created`, `inventory.adjusted`, `approval.completed`, `tax_invoice.registered`, `webhook.test` 스펙 정의 |

## 3. 변형 입력 테스트 목록 (`src/lib/publicApi/openapi.drift.test.ts`)
1. `1. OpenAPI 문서가 유효한 JSON이며 버전 3.1 규격을 준수해야 한다` (JSON 파싱 및 스키마/서버 검증)
2. `2. 엔터티 path 파라미터 enum이 PUBLIC_API_ENTITIES와 일치해야 한다` (엔터티 enum === `PUBLIC_API_ENTITIES`)
3. `3. webhooks 키가 WEBHOOK_EVENT_TYPES 5종 + webhook.test와 정확히 일치해야 한다` (`webhooks` 키 === 5종 + `webhook.test`)
4. `4. Error 스키마의 code enum이 API_ERROR_CODES 키 목록과 정확히 일치해야 한다` (Error.code enum === `Object.keys(API_ERROR_CODES)`)
5. `5. 각 엔터티 스키마 속성이 EXPORT_SPECS 컬럼 키 + id를 모두 포함해야 한다` (각 엔터티 스키마 속성 ⊇ `EXPORT_SPECS` 키 + `id`)
6. `6. 파일 안에 실제 API 키 또는 웹훅 시크릿 패턴이 노출되지 않아야 한다` (`cbk_[0-9a-f]{16}_`, `whsec_[A-Za-z0-9+/]{20,}` 미검출 단언)
7. `7. info.description에 서명 검증 예제와 고객 권고 사항이 포함되어야 한다` (§2.4 서명 검증 코드, §2.6/§3.5 고객 권고 텍스트 포함 확인)

## 4. verify 실행 결과
명령어:
`cmd /c "npx vitest run src/lib/publicApi/openapi.drift.test.ts && npx tsc --noEmit -p tsconfig.strict.json && npx eslint src/lib/publicApi/openapi.drift.test.ts --max-warnings=0 && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs"`

Exit Code: `0`

실행 출력 (끝 10줄):
```text
 Test Files  1 passed (1)
      Tests  7 passed (7)
   Start at  16:17:01
   Duration  741ms (transform 120ms, setup 0ms, import 189ms, tests 11ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
