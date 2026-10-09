# REPORT_QEXT1 — 품질 검사 기록 보관기간 12개월 연장 구매

## 1. 개요 및 변경 목적
- **배경**: 품질 검사 기록은 5년 경과 시 화면에서 잠기나, 기존 연장 API는 회사 단위의 읽지 않는 크레딧 숫자(`qms_attachment_extension_credits`)만 올리고 실제 검사 기록의 잠금은 해제되지 않으며, 화면에 구매 UI도 없었던 결함 수정.
- **해결책**:
  1. 잠금 단위인 검사 기록(`qms_inspection_results/{id}`)별 `retention_until` 절대 날짜를 트랜잭션으로 기록.
  2. 이미 만료된 과거 기록도 "오늘부터 12개월", 아직 유효한 기록은 "기존 만료일로부터 12개월" 연장(`computeNewRetentionUntil`).
  3. `System_Idempotency_Logs/{key}`를 통한 멱등성 보장으로 중복 차감 방지.
  4. 화면 표 상단에 `QmsRetentionExtendBar` 컴포넌트를 배치하여 잠긴 기록 선택 연장 UI 제공.

## 2. 작업 파일 목록 (owns 대조)
- `src/lib/retentionAccess.ts`: `retentionUntil` 인자 추가 및 만료일 상한 반영.
- `src/lib/retentionAccess.until.test.ts`: 신규 단위 테스트 (미래/과거/무효 날짜 등).
- `src/lib/qms/retentionExtend.logic.ts`: 순수 날짜 계산(`computeNewRetentionUntil`) 및 구간 할인(`priceFor`).
- `src/lib/qms/retentionExtend.logic.test.ts`: 순수 로직 단위 테스트 (윤일 2월 29일, 구간 금액 등).
- `src/app/api/qms/attachments/extend/route.ts`: 트랜잭션 기반 원자적 연장 + 멱등키 + Zod 스키마 API.
- `src/app/api/qms/attachments/extend/route.perm.test.ts`: 권한 검증 테스트 (허용 범위 내 수정).
- `src/app/api/qms/attachments/extend/route.ids.test.ts`: 신규 트랜잭션 엄격 목 테스트 (7건 전체 통과).
- `src/services/tokens/tokenConsumers.test.ts`: 토큰 차감 원장 테스트 (허용 범위 내 수정).
- `src/components/qms/tabs/QmsInspectionsTab.tsx`: 잠긴 기록 집계 및 `QmsRetentionExtendBar` 연동.
- `src/components/qms/tabs/QmsRetentionExtendBar.tsx`: 신규 연장 구매 바 컴포넌트.
- `src/locales/ko.json`: `qms.retention.*` 4개 키 추가.
- `src/locales/en.json`: `qms.retention.*` 4개 키 추가.
- `src/locales/ja.json`: `qms.retention.*` 4개 키 추가.
- `src/locales/zh.json`: `qms.retention.*` 4개 키 추가.
- `REPORT_QEXT1.md`: 본 보고서.

## 3. 기존 테스트 수정 원문 (허용 범위)
### (1) `src/app/api/qms/attachments/extend/route.perm.test.ts`
```ts
// 변경 전
const postReq = (body: Record<string, unknown> = { count: 1 }) =>
  new NextRequest('http://localhost:3000/api/qms/attachments/extend', {
    method: 'POST',
    body: JSON.stringify(body),
  });
...
const res = await POST(postReq({ count: 1 }));

// 변경 후
const validIdemKey = '11111111-2222-4333-8444-555555555555';
const postReq = (body: Record<string, unknown> = { ids: ['insp-1'], idempotency_key: validIdemKey }) =>
  new NextRequest('http://localhost:3000/api/qms/attachments/extend', {
    method: 'POST',
    body: JSON.stringify(body),
  });
...
const res = await POST(postReq({ ids: ['insp-1'], idempotency_key: validIdemKey }));
```

### (2) `src/services/tokens/tokenConsumers.test.ts`
```ts
// 변경 전
const res = await qmsExtendPOST(makePost('http://localhost/api/qms/attachments/extend', { count: 1 }));

// 변경 후
db._setDoc(`Companies/${cc}/qms_inspection_results/insp-1`, { created_at: '2020-01-01' });
const res = await qmsExtendPOST(makePost('http://localhost/api/qms/attachments/extend', { ids: ['insp-1'], idempotency_key: '11111111-2222-4333-8444-555555555551' }));
```

## 4. 새로고침 수단 현황
- `QmsDashboardView.tsx`가 `QmsInspectionsTab`에 `onRefresh` 함수를 넘기지 않는 구조(owns 밖 파일)이므로, `QmsInspectionsTab`에 선택적 `onRefresh` prop을 지원하도록 설계했습니다. `onRefresh`가 주어지지 않은 환경에서는 연장 성공 시 안내 토스트를 노출합니다.

## 5. Verify 검증 결과 (Exit Code 0)
```
[i18n-checker] Currently registered translation keys count: 7630
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (66) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (651) within ratchet limit (697).
✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 6. attempt 2 — 멱등 키 회사별 경로 분리
- **배경**: 프로젝트 공통 관례에 따라 멱등 키를 루트 컬렉션이 아닌 `Companies/{user_company_code}/System_Idempotency_Logs/{idempotency_key}` 하위로 격리 저장.
- **수정 파일**:
  1. `src/app/api/qms/attachments/extend/route.ts`: `adminDb.collection('Companies').doc(user_company_code).collection('System_Idempotency_Logs').doc(idempotency_key)`로 경로 변경 (그 외 로직 불변).
  2. `src/app/api/qms/attachments/extend/route.ids.test.ts`: 목 및 단언을 새 경로에 맞추고 "다른 회사의 같은 키는 중복으로 보지 않는다" 테스트 케이스 1건 추가 (총 8건 통과, 184줄 유지).
- **verify 전체 실행 결과 (Exit Code 0)**:
```
 Test Files  352 passed (352)
      Tests  2555 passed (2555)
   Start at  13:12:36
   Duration  20.39s (transform 16.91s, setup 0ms, import 129.13s, tests 10.07s, environment 70ms)

✅ [i18n-checker] All i18n checks passed cleanly!
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

