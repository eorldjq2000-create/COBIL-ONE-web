# REPORT_ADM-F5 — 개인정보 요구 처리함(관리자 + 고객사 접수)

## 1. 수정/생성 파일 목록 (owns 대조)

### Pure State Machine & Deadline Helpers
- `src/lib/privacy/types.ts` (43 lines) — 상태/유형/이력 데이터 타입 정의
- `src/lib/privacy/stateMachine.ts` (49 lines) — 상태 전이 표 및 append-only 이력 무결성 검증
- `src/lib/privacy/deadline.ts` (45 lines) — KST 역일 기준 10일 기한 계산 및 잔여일수 계산 (D-3, D-1, 초과)
- `src/lib/privacy/pii.ts` (43 lines) — 정보주체 성명 마스킹, 연락처 단방향 해시, 원문 개인정보 비저장 검증
- `src/lib/privacy/index.ts` (5 lines) — 모듈 export
- `src/lib/privacy/privacy.test.ts` (141 lines) — 순수 상태 전이, 기한, 마스킹 단위 테스트 (13 passing)
- `apps/admin/src/lib/privacy/types.ts` (43 lines)
- `apps/admin/src/lib/privacy/stateMachine.ts` (49 lines)
- `apps/admin/src/lib/privacy/deadline.ts` (45 lines)
- `apps/admin/src/lib/privacy/pii.ts` (43 lines)
- `apps/admin/src/lib/privacy/index.ts` (5 lines)
- `apps/admin/src/lib/privacy/privacy.test.ts` (141 lines) (13 passing)

### Admin API & UI
- `apps/admin/src/app/api/admin/privacy-requests/route.ts` (138 lines) — GET(필터링 및 기한순 정렬), POST(대리 접수, zod 검증, PII 최소화, 감사로그, 레이트리밋)
- `apps/admin/src/app/api/admin/privacy-requests/route.test.ts` (150 lines) (5 passing)
- `apps/admin/src/app/api/admin/privacy-requests/[id]/events/route.ts` (116 lines) — POST(상태 전이, append-only history 추가, 감사로그, 레이트리밋)
- `apps/admin/src/app/api/admin/privacy-requests/[id]/events/route.test.ts` (119 lines) (4 passing)
- `apps/admin/src/app/api/admin/privacy-requests/[id]/destruction-certificate/route.ts` (87 lines) — POST(파기 요구 DONE 건 대상 파기 확인서 발급)
- `apps/admin/src/app/api/admin/privacy-requests/[id]/destruction-certificate/route.test.ts` (123 lines) (4 passing)
- `apps/admin/src/app/api/admin/companies/[code]/dpa-consent/route.ts` (55 lines) — GET(고객사 DPA 동의 이력 조회)
- `apps/admin/src/app/api/admin/companies/[code]/dpa-consent/route.test.ts` (84 lines) (3 passing)
- `apps/admin/src/app/privacy-requests/page.tsx` (159 lines) — 관리자 처리함 페이지 (필터 탭, D-1/초과 경고 배지)
- `apps/admin/src/components/privacy/PrivacyRequestTable.tsx` (118 lines) — 요구 목록 테이블 컴포넌트
- `apps/admin/src/components/privacy/PrivacyDetailModal.tsx` (148 lines) — 요구 상세 및 타임라인, 다음 상태 전이 모달
- `apps/admin/src/components/privacy/PrivacyCreateModal.tsx` (174 lines) — 관리자 대리 접수 모달
- `apps/admin/src/components/privacy/DestructionCertificateModal.tsx` (152 lines) — 파기 확인서 열람 및 인쇄/PDF 저장 모달
- `apps/admin/src/components/privacy/DpaConsentModal.tsx` (127 lines) — DPA 동의 이력 조회 모달

### Customer App Settings API & UI
- `src/app/api/settings/privacy-requests/route.ts` (119 lines) — GET(회사 격리 목록 조회), POST(고객사 관리자 접수, verifyUser)
- `src/app/api/settings/privacy-requests/route.test.ts` (118 lines) (5 passing)
- `src/app/[lang]/settings/privacy-requests/page.tsx` (35 lines) — PermissionGuard 감싼 고객사 설정 페이지
- `src/app/[lang]/settings/privacy-requests/components/PrivacyRequestsContent.tsx` (184 lines) — 신규 접수 및 회사 요구 현황 테이블

### Deadline Cron
- `src/app/api/cron/privacy-request-deadlines/route.ts` (84 lines) — withCronRun 감싼 일일 기한 알림 크론 (D-3, D-1, 초과 인앱 알림)
- `src/app/api/cron/privacy-request-deadlines/route.test.ts` (157 lines) (3 passing)

> 모든 신규/수정 파일은 184줄 이하로 `wc -l <= 195` 규칙을 100% 준수합니다.

---

## 2. 검증 실제 출력 및 Exit Code

### Root Vitest (21/21 passed, Exit code: 0)
```text
 RUN  v4.1.12 C:/tmp/mydb-cloud

 ✓ src/lib/privacy/privacy.test.ts (13 tests) 8ms
 ✓ src/app/api/cron/privacy-request-deadlines/route.test.ts (3 tests) 9ms
 ✓ src/app/api/settings/privacy-requests/route.test.ts (5 tests) 12ms

 Test Files  3 passed (3)
      Tests  21 passed (21)
   Duration  396ms
```

### Admin Vitest (29/29 passed, Exit code: 0)
```text
 RUN  v4.1.10 C:/tmp/mydb-cloud/apps/admin

 ✓ src/lib/privacy/privacy.test.ts (13 tests) 11ms
 ✓ src/app/api/admin/privacy-requests/[id]/destruction-certificate/route.test.ts (4 tests) 10ms
 ✓ src/app/api/admin/companies/[code]/dpa-consent/route.test.ts (3 tests) 9ms
 ✓ src/app/api/admin/privacy-requests/route.test.ts (5 tests) 14ms
 ✓ src/app/api/admin/privacy-requests/[id]/events/route.test.ts (4 tests) 12ms

 Test Files  5 passed (5)
      Tests  29 passed (29)
   Duration  448ms
```

### Root ESLint (0 errors, Exit code: 0)
```text
npx eslint --ext .ts,.tsx src/lib/privacy src/app/api/settings/privacy-requests src/app/api/cron/privacy-request-deadlines src/app/[lang]/settings/privacy-requests
Clean exit 0.
```

### Admin Lint Guard (Exit code: 0)
```text
[Lint Guard] ESLint 규칙 위반 발견 건수: 127 (허용 기준선: 138)
[Lint Guard] PASS: 기준선을 127로 낮출 수 있습니다. (현재: 127 / 기존: 138)
```

---

## 3. 못 한 항목
- 없음 (계약 및 요구사항 전체 완료).

---

## 4. 범위 밖이라 안 고친 발견 사항
- `src/app/[lang]/settings/billing/components/CouponInput.tsx`: 타 에이전트 작업 파일에서 JSX 내 `: t('쿠폰 적용')` 패턴으로 인해 한글 JSX 래칫이 581 -> 582로 1건 증가되어 검출됨 (본 에이전트 생성 파일은 0건).
- `apps/admin/src/app/api/admin/subscription-invoices/`: 타 에이전트 작업 파일에서 MFA outcome 타입 불일치 에러 존재.
- 공용 파일(`apps/admin/src/components/Sidebar.tsx`, `vercel.json`, `src/locales/ko.json`, `firestore.rules`, `firestore.indexes.json`, `baseline.json`)은 지침에 따라 수정하지 않음.

---

## 5. 규칙 변경 목록 (Firestore Rules & Indexes)

### Firestore Rules (`firestore.rules`)
```rules
match /PrivacyRequests/{requestId} {
  // 고객사 관리자는 본인 회사 코드의 요구만 열람 가능
  allow read: if request.auth != null &&
                 resource.data.company_code == request.auth.token.company_code &&
                 request.auth.token.role in ['master', 'admin'];
  // 쓰기는 무결성 검증, PII 마스킹, 이력 보호를 위해 서버 API 전용으로 제한
  allow write: if false;
}
```

### Firestore Indexes (`firestore.indexes.json`)
```json
{
  "collectionGroup": "PrivacyRequests",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "company_code", "order": "ASCENDING" },
    { "fieldPath": "received_at", "order": "DESCENDING" }
  ]
},
{
  "collectionGroup": "PrivacyRequests",
  "queryScope": "COLLECTION",
  "fields": [
    { "fieldPath": "status", "order": "ASCENDING" },
    { "fieldPath": "due_at", "order": "ASCENDING" }
  ]
}
```

---

## 6. 오케스트레이터 병합용 번역 키 목록 (`src/locales/ko.json`)

```json
{
  "privacy_req_page_title": "정보주체 요구 관리",
  "privacy_req_page_subtitle": "개인정보 보호법 및 위탁약정 제9조에 따른 정보주체 권리 행사(열람·정정·삭제·정지·철회) 요구 접수 및 10일 처리 기한 관리",
  "privacy_req_no_permission": "권한이 없습니다. 마스터 또는 관리자만 정보주체 요구를 관리할 수 있습니다.",
  "privacy_req_new_btn": "+ 신규 요구 접수",
  "privacy_req_new_form_title": "정보주체 권리 행사 요구 접수",
  "privacy_req_type_label": "요구 유형",
  "privacy_req_type_access": "열람 (ACCESS)",
  "privacy_req_type_correction": "정정 (CORRECTION)",
  "privacy_req_type_deletion": "삭제·파기 (DELETION)",
  "privacy_req_type_suspension": "처리정지 (SUSPENSION)",
  "privacy_req_type_withdraw": "동의철회 (WITHDRAW_CONSENT)",
  "privacy_req_name_label": "정보주체 성명",
  "privacy_req_name_ph": "예: 홍길동 (첫 글자만 마스킹 보관)",
  "privacy_req_contact_label": "연락 수단 (전화번호/이메일)",
  "privacy_req_contact_ph": "예: 010-1234-5678 (단방향 해시로만 보관)",
  "privacy_req_note_label": "요구 세부 내용 및 비고",
  "privacy_req_note_ph": "요구 상세 내용 및 전달 사항",
  "privacy_req_cancel": "취소",
  "privacy_req_submit": "접수 등록",
  "privacy_req_submitting": "등록 처리중...",
  "privacy_req_loading": "요구 목록을 불러오고 있습니다...",
  "privacy_req_empty": "접수된 정보주체 요구 내역이 없습니다.",
  "privacy_req_col_received": "접수일",
  "privacy_req_col_type": "요구 유형",
  "privacy_req_col_subject": "정보주체 식별자",
  "privacy_req_col_due": "처리 기한 (KST)",
  "privacy_req_col_status": "상태",
  "privacy_req_col_result": "처리 결과",
  "privacy_req_status_received": "접수",
  "privacy_req_status_forwarded": "고객사 전달",
  "privacy_req_status_in_progress": "처리중",
  "privacy_req_status_done": "완료",
  "privacy_req_status_rejected": "반려",
  "privacy_req_toast_created": "정보주체 요구가 정상 접수되었습니다.",
  "privacy_req_toast_create_fail": "요구 접수에 실패했습니다.",
  "privacy_req_toast_load_fail": "요구 목록을 불러오지 못했습니다."
}
```
