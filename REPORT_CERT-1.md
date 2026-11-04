# REPORT: CERT-1 — 인증관리 서버(API·계산)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/lib/qms/certifications/types.ts`: 인증 상태 및 레코드 타입 정의
- `src/lib/qms/certifications/transitions.ts`: 상태 전이 매트릭스 및 전이 순수 함수
- `src/lib/qms/certifications/transitions.test.ts`: 상태 전이 단위 테스트
- `src/lib/qms/certifications/urgency.ts`: KST 기준 만료 및 사후심사 D-Day/긴급도 계산, WIREFRAME 포맷 헤더 순수 함수
- `src/lib/qms/certifications/urgency.test.ts`: WIREFRAME 규격 및 D-60/D-30 기한 계산 테스트
- `src/lib/qms/certifications/branchFilter.ts`: 지점 격리 필터 함수
- `src/lib/qms/certifications/branchFilter.test.ts`: 지점 스코프 격리 테스트
- `src/services/qms/certifications/certValidation.ts`: zod 유효성 검사 스키마 및 날짜 정합성 검증
- `src/services/qms/certifications/certRecordService.ts`: Firestore 트랜잭션, 감사로그(`logAuditAction`), 불변 이력(`history` 서브컬렉션), 회계 월 마감 잠금(`assertMonthOpen`) 검사
- `src/services/qms/certifications/certReminderService.ts`: 만료/사후심사 D-60/D-30 기한 알림(`NotificationTriggerService.sendNotification`) 및 중복 방지
- `src/app/api/qms/certifications/route.ts`: 목록 조회(GET) 및 신규 등록(POST) API
- `src/app/api/qms/certifications/route.test.ts`: GET/POST API 및 월 마감 409 검증 테스트
- `src/app/api/qms/certifications/[id]/route.ts`: 단건 조회(GET), 상태 전이/정보 수정(PATCH), 폐기/취소(DELETE) API
- `src/app/api/qms/certifications/certId.route.test.ts`: [id] 라우트 상태 전이 및 수정 테스트
- `src/app/api/qms/certifications/reminders/route.ts`: 기한 알림 스캔/발송 트리거 POST API
- `src/app/api/qms/certifications/reminders.route.test.ts`: 알림 스캔 라우트 테스트

## 2. 검증 실제 출력 및 Exit Code
### A. Vitest 단위 및 API 테스트
```text
npx.cmd vitest run src/lib/qms/certifications src/app/api/qms/certifications
✓ src/lib/qms/certifications/transitions.test.ts (6 tests)
✓ src/lib/qms/certifications/branchFilter.test.ts (3 tests)
✓ src/lib/qms/certifications/urgency.test.ts (6 tests)
✓ src/app/api/qms/certifications/reminders.route.test.ts (2 tests)
✓ src/app/api/qms/certifications/certId.route.test.ts (6 tests)
✓ src/app/api/qms/certifications/route.test.ts (6 tests)
Test Files  6 passed (6)
Tests  29 passed (29)
Exit code: 0
```

### B. ESLint
```text
npx.cmd eslint --ext .ts,.tsx --max-warnings 0 src/lib/qms/certifications src/services/qms/certifications src/app/api/qms/certifications
(0 warnings, 0 errors)
Exit code: 0
```

### C. Harness 가드
```text
node scripts/harness/kst-guard.mjs
[kst-guard] 실측치: A(toLocale)=82, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
Exit code: 0

node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
Exit code: 0
```

## 3. 미수행 항목
- 없음 (모든 SPEC 요구사항 구현 및 테스트 통과 완료)

## 4. 범위 밖이라 미수정한 발견 사항
- `src/locales/ko.json` 및 `scripts/harness/baseline.json`: 서브에이전트 공유 파일 수정 금지 지침에 따라 수정하지 않음 (신규 키 목록은 완료 보고에 전달).
