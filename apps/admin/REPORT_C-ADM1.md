# REPORT: C-ADM1 관리자앱 킬스위치·한도 설정

## 1. 작업 번호별 대비 표

| 작업 번호 | 계약 요구사항 | 구현 내용 및 파일 위치 | 상태 |
|---|---|---|---|
| 작업 1 | `ALLOWED_KILL_SWITCH_KEYS`에 `'public_api','customer_webhook'` 추가, `defaultSwitches()`에서 이 둘만 false 설정, 패널 라벨 "공개 API", "고객 웹훅 발송" | `src/lib/killSwitches.ts`에 2개 키 추가 및 기본값 false 설정, `src/components/system/KillSwitchPanel.tsx`에 패널 메타데이터 등록 | 완료 |
| 작업 2 | `system-config`: `NON_SECRET`에 §5 숫자 키 6개 추가 및 정수·범위 검증 (밖이면 400 `INVALID_INTEGRATION_LIMIT`), superAdmin 권한 체크(403) | `src/app/api/admin/system-config/route.ts`에 6개 키 추가, `INTEGRATION_LIMIT_RULES` 검증 및 superAdmin 권한 가드 적용 | 완료 |
| 작업 3 | `IntegrationLimitsPanel`은 `CodefSettingsPanel` 구조 복사해 제작 및 `page.tsx` 마운트 (2줄) | `src/components/system/IntegrationLimitsPanel.tsx` 신규 생성(171줄, 200줄 이하 준수), `src/app/system-api/page.tsx`에 import 및 컴포넌트 마운트 | 완료 |
| 작업 4 | 기존 kill-switches 테스트의 기대 객체에 새 키 2개 추가만 | `src/app/api/admin/kill-switches/route.test.ts`의 it 4, it 6에 `public_api: false`, `customer_webhook: false` 기대값 추가 (기존 단언 유지) | 완료 |

## 2. 변형 입력 테스트 목록

### `src/lib/killSwitches.integrations.test.ts`
- `1: should include public_api and customer_webhook in ALLOWED_KILL_SWITCH_KEYS`
- `2: defaultSwitches should have public_api and customer_webhook as false, and others as true`
- `3: each key in defaultSwitches should be in ALLOWED_KILL_SWITCH_KEYS`

### `src/app/api/admin/system-config/route.integrations.test.ts`
- `1: should return 403 and perform 0 writes when non-superAdmin attempts to update limits` (super admin이 아니면 403, 쓰기 0회)
- `2: should return 400 and perform 0 writes for invalid limits (0, -1, 1.5, "300", max+1)` (한도: 0·-1·1.5·'300'·상한+1 → 400 `INVALID_INTEGRATION_LIMIT`, 쓰기 0회)
- `3: should save boundary limit values successfully (min & max)` (경계값 저장 성공 및 DB 머지)
- `4: should return integration limit keys as plain numbers without masking on GET` (GET에서 새 키 6개가 masked 객체 없이 평문 숫자로 노출)

### `src/app/api/admin/kill-switches/route.test.ts` (기존 보강)
- `3: should create all 5 keys as true when doc does not exist and codef_finance is true`
- `4: should update only the target key when doc exists` (새 키 2개 false 포함 확인)
- `6: GET should return exists: false and default true values when doc not found` (문서 없음 GET 시 public_api, customer_webhook은 false, 기존 키는 true 확인)

## 3. verify 실행 결과 (끝 10줄)

명령:
`npx vitest run src/app/api/admin/system-config/ src/app/api/admin/kill-switches/ src/lib/killSwitches.integrations.test.ts && npx tsc --noEmit && node scripts/harness/line-guard.mjs && node scripts/harness/kst-guard.mjs`

실제 출력 (끝 10줄):
```
 Test Files  4 passed (4)
      Tests  37 passed (37)
   Start at  16:34:16
   Duration  723ms (transform 140ms, setup 0ms, import 1.11s, tests 53ms, environment 0ms)

[line-guard] 현재 200줄 초과 파일 개수: 26 (기준선: 26)
[line-guard] 통과: 200줄 초과 파일 개수가 기준선과 일치합니다.
[kst-guard] 실측치: A(toLocale)=0, B(+9h)=0, C(JSX toISO)=0
[kst-guard] 기준선: A=0, B=0, C=0
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
Exit Code: 0

## 4. 수정한 파일 목록 (owns 대조)
- `src/lib/killSwitches.ts` (수정)
- `src/components/system/KillSwitchPanel.tsx` (수정)
- `src/app/api/admin/system-config/route.ts` (수정)
- `src/app/api/admin/kill-switches/route.test.ts` (수정)
- `src/app/system-api/page.tsx` (수정)
- `src/components/system/IntegrationLimitsPanel.tsx` (신규)
- `src/app/api/admin/system-config/route.integrations.test.ts` (신규)
- `src/lib/killSwitches.integrations.test.ts` (신규)
- `REPORT_C-ADM1.md` (신규)
모든 변경 파일은 `owns` 목록 내에 완벽하게 일치합니다.
