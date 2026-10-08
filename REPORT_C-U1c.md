# REPORT C-U1c: 연동센터 웹훅·공개 API 행 상태 연결

## 1. 수정한 파일 목록 (`owns` 대조)
- [x] `src/lib/integrations/integrationStatus.ts`
- [x] `src/app/api/settings/integrations/route.ts`
- [x] `src/components/settings/tabs/IntegrationCenterCard.tsx`
- [x] `src/locales/ko.json`
- [x] `src/locales/en.json`
- [x] `src/locales/ja.json`
- [x] `src/locales/zh.json`
- [x] `src/lib/integrations/integrationStatus.live.test.ts` (신규)
- [x] `src/app/api/settings/integrations/route.live.test.ts` (신규)
- [x] `REPORT_C-U1c.md` (신규)

## 2. 작업 번호별 대비 표 (§4 표 대비 구현)

| 작업 | 항목 | 기존 상태 | 변경 후 상태 |
|---|---|---|---|
| 작업 1 | `BuildIntegrationRowsInput` 스키마 확장 | 기존 7개 필드만 존재 | `publicApiEnabled`, `webhookEnabled`, `planPaid`, `activeApiKeys`, `activeEndpoints`, `webhookFailing`, `webhookKeyConfigured` 7개 필드 추가 |
| 작업 2 | `public_api` 상태 판정 로직 (§4) | 고정 `PREPARING` / `개발 중 — REST API 릴리즈 예정` | 1) 스위치 꺼짐 -> `PREPARING` / `개발 중 — REST API 릴리즈 예정`<br>2) 유료 아님 -> `NOT_CONNECTED` / `유료 요금제에서 사용 가능`<br>3) 활성 키 0개 -> `NOT_CONNECTED` / `API 키 발급 필요`<br>4) 그 밖 -> `CONNECTED` / `API 키 사용 중` |
| 작업 3 | `webhook` 상태 판정 로직 (§4) | 고정 `PREPARING` / `개발 중 — 파트너사 연동 준비 중` | 1) 스위치 꺼짐 -> `PREPARING` / `개발 중 — 파트너사 연동 준비 중`<br>2) 유료 아님 -> `NOT_CONNECTED` / `유료 요금제에서 사용 가능`<br>3) env 키 없음 -> `NOT_CONNECTED` / `운영자 설정 필요`<br>4) ACTIVE 엔드포인트 0개 -> `NOT_CONNECTED` / `엔드포인트 등록 필요`<br>5) failing_since / AUTO_FAILING -> `NOT_CONNECTED` / `전송 실패 — 확인 필요`<br>6) 그 밖 -> `CONNECTED` / `엔드포인트 연결됨` |
| 작업 4 | 연동센터 UI 및 i18n 연결 | switch문에 기존 고정 문구만 존재 | `getIntegrationDetail`에 정적 `t()` 케이스 6개 추가 및 `ko`, `en`, `ja`, `zh` 사전 등록 완료 |
| 작업 5 | GET `/api/settings/integrations` 연동 | 고정 행 반환 | 회사 문서 1회, `WebhookConfigs/{cc}` 1회, `PublicApiKeys` 쿼리 1회, 킬스위치(캐시) 조회 후 실제 상태 전달. 쓰기 0회, 비관리자 403 유지 |

## 3. 변형 입력 테스트 목록

### `src/lib/integrations/integrationStatus.live.test.ts` (§4 표 10개 조건)
1. `1. public_api: 스위치 꺼짐 -> PREPARING / 개발 중 — REST API 릴리즈 예정`
2. `2. public_api: 유료 아님 -> NOT_CONNECTED / 유료 요금제에서 사용 가능`
3. `3. public_api: 활성 키 0개 -> NOT_CONNECTED / API 키 발급 필요`
4. `4. public_api: 그 밖 -> CONNECTED / API 키 사용 중`
5. `5. webhook: 스위치 꺼짐 -> PREPARING / 개발 중 — 파트너사 연동 준비 중`
6. `6. webhook: 유료 아님 -> NOT_CONNECTED / 유료 요금제에서 사용 가능`
7. `7. webhook: env 키 없음 -> NOT_CONNECTED / 운영자 설정 필요`
8. `8. webhook: ACTIVE 엔드포인트 0개 -> NOT_CONNECTED / 엔드포인트 등록 필요`
9. `9. webhook: failing_since가 있거나 AUTO_FAILING -> NOT_CONNECTED / 전송 실패 — 확인 필요`
10. `10. webhook: 그 밖 -> CONNECTED / 엔드포인트 연결됨`

### `src/app/api/settings/integrations/route.live.test.ts` (라우트 검증)
1. `비관리자(staff) 요청 시 403 반환 및 쓰기 0회`
2. `관리자 요청 시 회사 1·설정 1·키 쿼리 1번 읽고 쓰기 0회 및 실제 상태 반환`
3. `웹훅 실패 및 API 키 만료 상태 반영 및 쓰기 0회`

## 4. verify 실행 결과 (끝 10줄 및 종료 코드)
- 실행 명령: `cmd /c "npx vitest run src/lib/integrations/ src/app/api/settings/integrations/ && node scripts/check_i18n.js && npx tsc --noEmit -p tsconfig.strict.json && npx eslint src/lib/integrations/integrationStatus.ts src/app/api/settings/integrations/route.ts src/components/settings/tabs/IntegrationCenterCard.tsx src/lib/integrations/integrationStatus.live.test.ts src/app/api/settings/integrations/route.live.test.ts --max-warnings=0 && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs"`
- 종료 코드: `exit 0`
- 출력 끝 10줄:
```text
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```

## 5. 범위 밖 발견 사항 및 미수행 항목
- 미수행 항목: 없음 (계약의 모든 항목 100% 완료)
- 범위 밖이라 안 고친 사항: 없음 (owns 지정 파일만 정확히 수정 및 신규 생성)
