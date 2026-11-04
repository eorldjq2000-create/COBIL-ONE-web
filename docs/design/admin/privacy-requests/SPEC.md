# F5 개인정보 요구 처리함 — SPEC

## 1. 데이터
`PrivacyRequests/{id}`: `{company_code, type:'ACCESS'|'CORRECTION'|'DELETION'|'SUSPENSION'|'WITHDRAW_CONSENT', subject_ref(정보주체 식별 최소정보 — 이름 마스킹·연락 수단 해시), received_at, received_via:'EMAIL'|'SUPPORT'|'CUSTOMER_ADMIN', due_at(=received_at+10일 KST), status:'RECEIVED'|'FORWARDED'|'IN_PROGRESS'|'DONE'|'REJECTED', history:[{at, by, action, note}] (append-only), result_note}`.
- 원문 개인정보는 저장하지 않는다(최소화) — 연락 수단은 해시, 이름은 첫 글자만.
- rules: 관리자 읽기/쓰기는 서버만, 고객사 관리자는 자기 회사 건 읽기 — 변경 목록.

## 2. API
관리자: GET/POST `/api/admin/privacy-requests`, POST `…/{id}/events`(상태 전이 + 메모, 허용 전이 표 고정), GET `/api/admin/companies/{cc}/dpa-consent`(동의 시각·버전·사업자번호 — 기존 DPA 동의 저장 위치 재확인), POST `…/{id}/destruction-certificate`(파기 확인서 PDF — 기존 PDF 유틸 재사용).
고객앱(고객사 관리자): POST `/api/settings/privacy-requests`(자기 회사로만), GET 목록.

## 3. 알림·크론
일 1회: D-3·D-1·초과 건 관리자 알림 + 고객사 관리자 앱 알림(기존 알림 서비스). F4 헬퍼로 감싼다.

## 4. 화면
관리자 `/privacy-requests`: 기한 순 표(빨강 D-1·초과), 상세(이력 타임라인, 다음 상태 버튼, 확인서 발급). 고객앱: 설정 > 개인정보 > "정보주체 요구" 목록·등록(i18n 키 ko.json 만).

## 5. 시험
기한 계산(KST, 주말 포함 역일 10일 — 법령 기준 재확인 open), 상태 전이 표, history 수정 불가, 고객사 격리, 개인정보 최소화(원문 미저장).

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
