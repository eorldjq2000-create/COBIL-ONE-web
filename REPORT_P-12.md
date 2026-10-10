# REPORT — P-12 거래처 포털 관리 화면 구현

## 1. 개요 및 계약 이행 결과
- **의도**: P-12 고객조회포털 내부 화면 구현. 거래처 관리 표 작업 칸에 '포털' 버튼 추가, 클릭 시 '포털 담당자 창' 모달 표시, 담당자 목록·초대·재설정·재발송·취소·사용 중지·다시 초대 기능 제공. 링크와 6자리 코드는 1회성 분리 노출(메일 본문 코드 미포함). 회사 전체 설정(원장 표시 스위치) 및 접속 기록 보기는 대표/관리자 권한에만 노출.
- **결과**: 전체 verify 게이트 100% 통과 (exit code 0).

## 2. 변경된 파일 목록 (`owns` 범위 준수 대조)
수정 및 생성된 파일 목록 (전부 owns 지정 파일):
- `src/components/warehouse/clients/ClientsTable.tsx` (수정)
- `src/components/warehouse/ClientsContent.tsx` (수정)
- `src/components/warehouse/clients/portal/portalModal.logic.ts` (신규)
- `src/components/warehouse/clients/portal/portalModal.logic.test.ts` (신규)
- `src/components/warehouse/clients/portal/portalRequests.ts` (신규)
- `src/components/warehouse/clients/portal/portalRequests.test.ts` (신규)
- `src/components/warehouse/clients/portal/usePortalClient.ts` (신규)
- `src/components/warehouse/clients/portal/PortalClientModal.tsx` (신규)
- `src/components/warehouse/clients/portal/PortalUserList.tsx` (신규)
- `src/components/warehouse/clients/portal/PortalInviteForm.tsx` (신규)
- `src/components/warehouse/clients/portal/PortalLinkResult.tsx` (신규)
- `src/components/warehouse/clients/portal/portalLinkResult.test.ts` (신규)
- `src/components/warehouse/clients/portal/PortalDisableDialog.tsx` (신규)
- `src/components/warehouse/clients/portal/PortalAccessLogView.tsx` (신규)
- `src/locales/ko.json` (수정)
- `src/locales/en.json` (수정)
- `src/locales/ja.json` (수정)
- `src/locales/zh.json` (수정)
- `REPORT_P-12.md` (신규)

## 3. 세부 항목별 결과
1. **portalModal.logic.ts**:
   - `canShowPortalButton`: 대표/관리자 또는 (영업 쓰기 && 수주 승인) 권한 체크.
   - `classifyUserStatus` & `statusLabel`: 서버 status 한국어 문장 4종 및 ACTIVE/DISABLED 분류, 모르는 문구는 '상태 확인 필요'로 안전 처리.
   - `userActions`: ACTIVE, PENDING_LEASE, PENDING_RESET, PENDING_EXPIRED, DISABLED, UNKNOWN 액션 진리표 구현.
   - `formatKstMdHm`, `formatKstDate`: `Intl.DateTimeFormat` + Asia/Seoul 기반 포맷팅 (kst-guard 통과).
   - `validateInviteInput`, `validateDisableReason`: 공백 제거, 정규식 이메일, 40자/200자 길이 검증(`Array.from`).
   - `formatCode`: 6자리 숫자를 공백 1칸씩 분리 표시.
   - `buildMailto`: 본문이나 제목에 코드가 포함된 경우 `null`을 반환하여 메일 본문 코드 유출 원천 차단.
   - `portalErrorText`: 표 4번의 모든 오류 코드를 switch + 리터럴 `t('...')`로 매핑.
   - 접속 기록 헬퍼: `logActionLabel`, `logFlagLabels`, `logAtToMs`, `nameByUid`.
2. **portalRequests.ts**:
   - `import type`으로 서버 타입 참조.
   - 8종 요청 빌더: URL 인코딩 적용, Idempotency-Key 필수 4종 분기, 불필요한 본문 배제.
   - `parseErrorCode`, `parseLinkResult`: 안전 파싱.
3. **usePortalClient.ts**:
   - `busyRef` 기반 동시 1건 실행 가드.
   - 변경 동작마다 `crypto.randomUUID()`로 새 `Idempotency-Key` 생성.
   - `parseLinkResult` ok 시 링크/코드 메모리 상태 저장, reload 후 성공 토스트.
4. **컴포넌트 6종**:
   - `PortalClientModal`: `ModalPortal` 기반 오버레이, 375px 전체화면 시트, `can_manage_settings` 조건부 회사 설정 렌더링.
   - `PortalUserList`: 담당자 목록, 상태 라벨, 사용자 액션 분기, 대기 중 초대 목록, 터치 44px 이상 버튼.
   - `PortalInviteForm`: 인라인 검증 오류 메시지, 제출 중 비활성화.
   - `PortalLinkResult`: 링크 복사, 메일 앱 연동, 모바일 `navigator.share` 분기, 분리된 확인 코드(복사 버튼 없음).
   - `PortalDisableDialog`: 사유 필수 입력 다이얼로그.
   - `PortalAccessLogView`: 커서 기반 페이징, 중복 id 필터링.
5. **기존 화면 수정**:
   - `ClientsTable.tsx`: `Link2` 아이콘 추가, `canShowPortalButton` 계산 후 작업 칸 첫 버튼으로 렌더.
   - `ClientsContent.tsx`: `portalClient` state 선언 및 `PortalClientModal` 연동.
6. **로케일 4종**:
   - `ko.json`, `en.json`, `ja.json`, `zh.json` 에 73개 키 추가.
   - 기존 `복사`, `잠김` 미번역 교정.
   - BOM 없음, CRLF 줄바꿈 유지, `JSON.parse` 유효성 검증 완료.

## 4. 특이사항 및 요구 지표 검증 결과
- **접속 기록 `at` 직렬화 모양 확인 결과**:
  `firebase-admin/firestore`의 `Timestamp.fromMillis(1760000000500)`를 `JSON.parse(JSON.stringify(...))` 직렬화 시 `{_seconds: 1760000000, _nanoseconds: 500000000}` 형태이며, `logAtToMs`를 통해 `1760000000500`으로 정확히 복원됨을 `portalModal.logic.test.ts` 단위 테스트로 확인 완료.
- **`typeof navigator.share` 사용 줄 번호**:
  `src/components/warehouse/clients/portal/PortalLinkResult.tsx` 75행:
  `{typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (`
- **동시 1건 처리 줄 번호**:
  `src/components/warehouse/clients/portal/usePortalClient.ts` 77행:
  `if (busyRef.current) return false;`
- **단위 테스트 결과**:
  `src/components/warehouse` 대상 4개 테스트 파일, 31개 테스트 전체 통과 (0 failures).

## 5. Verify 실제 실행 결과 (끝 10줄)
```
> my-db@1.0.0 check-i18n
> node scripts/check_i18n.js

[i18n-checker] Currently registered translation keys count: 8225
[i18n-checker] Other missing keys ratchet baseline (maxMissingI18nKeys): 129
[i18n-checker] Hardcoded Korean JSX ratchet baseline (maxHardcodedKoreanJsx): 697
[i18n-checker] Dynamic t(identifier) calls ratchet baseline (maxDynamicI18nCalls): 97
✅ [i18n-checker] 0 dot-notation translation keys missing.
✅ [i18n-checker] Other missing keys count (102) within ratchet limit (129).
✅ [i18n-checker] Dynamic t(identifier) calls count (97) within ratchet limit (97).
✅ [i18n-checker] Hardcoded Korean JSX count (658) within ratchet limit (697).
⚠️ [i18n-checker] WARN: Detected 5 candidate files defining constant objects with Korean values:
  - src/components/common/BusinessCheckInput.tsx
  - src/components/common/MesWeatherWidget.tsx
  - src/components/common/OcrDocumentScannerModal.tsx
  - src/components/finance/CreditRiskAlarmBanner.tsx
  - src/components/PolicyModal.tsx
✅ [i18n-checker] All i18n checks passed cleanly!
```
Exit code: 0
